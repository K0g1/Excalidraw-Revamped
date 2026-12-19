"""Pin a Playwright target to the actual Chrome MV3 test fixture, not a PWA."""
import hashlib
import os
import re
import time
from pathlib import Path
from urllib.parse import urlsplit

IDENTITY = '''()=>{
  const rt=globalThis.chrome?.runtime;
  if(!rt?.id||typeof rt.getManifest!=='function')return null;
  const m=rt.getManifest();
  return [rt.id,m.version,m.manifest_version,m.background?.service_worker];
}'''
_ID = re.compile(r'[a-p]{32}\Z')
_FILE = re.compile(r'(?:[A-Za-z0-9_][A-Za-z0-9_.-]*/)*[A-Za-z0-9_][A-Za-z0-9_.-]*\.js\Z')


def installed_worker(context, manifest, *, timeout=20000, owner=None):
    """Return (verified worker, Chrome extension base URL) from this context.

    Both already-running workers and future serviceworker events are filtered.
    Retry a candidate lost to normal startup/stop/reload; never accept a page
    worker or a URL-only match if runtime identity is missing or mismatched.
    """
    path=manifest.get('background',{}).get('service_worker')
    ver=manifest.get('version')
    if not isinstance(path,str) or not _FILE.fullmatch(path) or manifest.get('manifest_version')!=3 or not ver:
        raise ValueError('Expected a pinned MV3 background service-worker path and runtime version')
    if owner is not None and not _ID.fullmatch(owner):raise ValueError('Invalid pinned Chrome extension ID')

    def match(worker):
        try:
            u=urlsplit(worker.url)
            if (u.scheme=='chrome-extension' and _ID.fullmatch(u.netloc) and u.path=='/'+path
                and not u.query and not u.fragment and (owner is None or owner==u.netloc)):
                return u.netloc
        except (TypeError,ValueError):pass
        return None

    deadline=time.monotonic()+timeout/1000
    seen=set();rejected=0;queued=None
    while time.monotonic()<=deadline:
        workers=list(context.service_workers)
        if queued is not None and queued not in workers:workers.append(queued)
        queued=None;verified={}
        for worker in workers:
            eid=match(worker)
            if not eid:continue
            seen.add(eid)
            try:actual=worker.evaluate(IDENTITY)
            except Exception:
                rejected+=1;continue # terminated while evaluated; rescan after restart
            if actual==[eid,ver,3,path]:verified[eid]=worker
            else:rejected+=1
        if len(verified)>1:raise RuntimeError('More than one verified MV3 fixture is running in the test profile')
        if verified:
            eid,worker=next(iter(verified.items()))
            return worker,'chrome-extension://'+eid+'/'
        ms=max(1,min(500,int((deadline-time.monotonic())*1000)))
        try:queued=context.wait_for_event('serviceworker',predicate=lambda w:match(w) is not None,timeout=ms)
        except Exception as err:
            # Real Playwright timeouts and test fixtures share the class name;
            # a closed or failed browser is not a normal launch-order delay.
            if err.__class__.__name__ not in ('TimeoutError','PlaywrightTimeoutError'):raise
    raise RuntimeError(f'No verified installed MV3 worker for /{path} version {ver}; '
                       f'{len(seen)} exact URL candidate(s), {rejected} unsuccessful runtime check(s)')


def verify_launch_profile(context, profile, extension):
    """Verify the exact passed disposable profile and unpacked ZIP directory.

    Reports booleans only. Does not read cookies, Chrome preferences, or any
    pre-existing browser data. `--enable-automation` is Playwright's default.
    """
    c=context.new_cdp_session(context.pages[0])
    try:args=c.send('Browser.getBrowserCommandLine')['arguments']
    finally:c.detach()
    def exact(flag,directory):
        hits=[]
        for i,arg in enumerate(args):
            if arg.startswith(flag+'='):hits.append(arg.split('=',1)[1])
            elif arg==flag and i+1<len(args):hits.append(args[i+1])
        return len(hits)==1 and hits[0] and Path(hits[0]).resolve()==Path(directory).resolve()
    result={'exactDisposableProfile':exact('--user-data-dir',profile),'exactUnpackedInstall':exact('--load-extension',extension),
            'onlyRequestedExtensionEnabled':exact('--disable-extensions-except',extension)}
    if not all(result.values()):raise RuntimeError('Chromium did not use the exact disposable profile and unpacked extension directories')
    return result


def warm_owned_posix_worker(context, extension, manifest, report):
    """Prove the installed MV3 service worker on its own real extension page.

    Mac CDP sometimes misses Playwright's worker-target event. The production
    worker's authenticated, read-only local-status reply remains a hard gate.
    Record Chrome's browser-level Target observation separately.
    """
    if os.name != 'posix' or 'key' in manifest:
        raise ValueError('Expected the existing keyless POSIX unpacked package')
    number = hashlib.sha256(os.fsencode(Path(extension).resolve(strict=True))).hexdigest()[:32]
    owner = number.translate(str.maketrans('0123456789abcdef', 'abcdefghijklmnop'))
    worker_path = manifest['background']['service_worker']
    expected = [owner, manifest['version'], 3, worker_path]
    base = f'chrome-extension://{owner}/'
    url = base + 'updates.html'
    status = report['installedWorkerStartup'] = {
        'stage':'extension-page', 'packagedPageVerified':False,
        'backgroundRuntimeVerified':False, 'attempts':0,
    }
    page = context.new_page()
    try:
        until = time.monotonic() + 14
        while True:
            status['attempts'] += 1
            try:
                if page.url != url or not status['packagedPageVerified']:
                    page.goto(url, wait_until='domcontentloaded', timeout=2500)
                if page.url != url or page.evaluate(IDENTITY) != expected:
                    status['lastProbeError'] = 'UnexpectedExtensionRuntime'
                else:
                    status.update(stage='background-rpc', packagedPageVerified=True)
                    reply = page.evaluate("""async()=>Promise.race([
                      chrome.runtime.sendMessage({type:'exr-updates-v1',op:'status'}).catch(()=>null),
                      new Promise(resolve=>setTimeout(()=>resolve(null),1500))
                    ])""")
                    version = (reply.get('data') or {}).get('installed') if isinstance(reply,dict) and reply.get('ok') is True else None
                    if version == manifest['version']:
                        status.update(stage='verified', backgroundRuntimeVerified=True)
                        status.pop('lastProbeError', None)
                        break
                    status['lastProbeError'] = 'NoMatchingAuthenticatedWorkerResponse'
            except Exception as e:
                status['lastProbeError'] = type(e).__name__
                if page.is_closed(): raise
            if time.monotonic() >= until:
                raise RuntimeError('The exact installed MV3 worker did not answer authenticated local status')
            page.wait_for_timeout(180)
        return base
    finally:
        cdp = None
        try:
            cdp = context.browser.new_browser_cdp_session()
            targets = cdp.send('Target.getTargets',{'filter':[{'type':'service_worker','exclude':False},{'exclude':True}]})
            status['directWorkerTargetObserved'] = any(
                t.get('type') == 'service_worker' and t.get('url') == base+worker_path
                for t in targets['targetInfos'])
        except Exception as exc:
            status['directWorkerTargetError'] = type(exc).__name__
        finally:
            if cdp is not None:
                try: cdp.detach()
                except Exception: pass
        if not page.is_closed(): page.close()
