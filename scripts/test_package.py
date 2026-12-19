import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
import unittest
import zipfile
import package

class PackageTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        self.base=Path(tmp.name);self.root=self.base/'extension';self.root.mkdir()
        self.m=json.loads((package.EXT/'manifest.json').read_text())
        for e in self.m['content_scripts']:
            for p in e.get('js',[])+e.get('css',[]):
                fp=self.root/p;fp.parent.mkdir(parents=True,exist_ok=True);fp.write_text('/* packaged fixture */\n')
        for e in self.m.get('web_accessible_resources',[]):
            for p in e['resources']:(self.root/p).write_text('<!doctype html><title>fixture</title>')
        (self.root/'editor-pane.html').write_text('<link rel="stylesheet" href="selection-lens.css"><link rel="stylesheet" href="ghost-preview.css">'+''.join(f'<script src="{mod}"></script>' for mod in package.SPLIT_STACK))
        (self.root/'pdf-pane.html').write_text('<script src="appearance.js"></script><script type="module" src="pdf-pane.mjs"></script>')
        (self.root/'workspace-drop.html').write_text('<script src="appearance.js"></script><script src="workspace.js"></script><script src="workspace-drop-frame.js"></script>')
        shutil.copytree(package.EXT/'pdf-renderer-assets',self.root/'pdf-renderer-assets')
        for p in ('organize-layout.js','organize-worker.js','workspace-drop-auth.js','workspace-drop-frame.js','workspace-drop.css','pdf-pane-auth.js','pdf-pane-geometry.mjs','pdf-pane-search.mjs','pdf-pane.mjs','pdf-pane.css','update-core.js','update-worker.js','updates.html','updates-page.js','updates.css'):(self.root/p).write_text('/* fixture */')
        (self.root/self.m['background']['service_worker']).write_text('/* fake worker */\n')
        shutil.copytree(package.EXT/'icons',self.root/'icons');self.save()
    def save(self):
        (self.root/'manifest.json').write_text(json.dumps(self.m))
    def test_ghost_preview_has_script_and_style_in_both_editors(self):
        pane=self.root/'editor-pane.html'
        original=pane.read_text()
        pane.write_text(original.replace('<link rel="stylesheet" href="ghost-preview.css">',''))
        with self.assertRaisesRegex(package.InvalidPackage,'branch staging styles'):
            package.validate(self.root)
        pane.write_text(original)
        primary=next(cs for cs in self.m['content_scripts'] if cs.get('world')=='MAIN')
        primary['js'].remove('editor-ghost-preview.js');self.save()
        with self.assertRaisesRegex(package.InvalidPackage,'run in MAIN'):
            package.validate(self.root)
    def test_zip_is_rooted_and_identical_after_mtime_change(self):
        first,sha=package.build(self.base/'first', self.root)
        for p in self.root.rglob('*'):os.utime(p,(1734567890,1734567890))
        second,sha2=package.build(self.base/'second', self.root)
        self.assertEqual(sha,sha2);self.assertEqual(first.read_bytes(),second.read_bytes())
        with zipfile.ZipFile(second) as z:
            self.assertIn('manifest.json',z.namelist());self.assertIsNone(z.testzip())
            self.assertTrue(all(i.date_time==(1980,1,1,0,0,0) for i in z.infolist()))
        self.assertEqual(hashlib.sha256(second.read_bytes()).hexdigest(),sha)
    def test_broader_scope_fails(self):
        self.m['content_scripts'][0]['matches']=['<all_urls>'];self.save()
        with self.assertRaisesRegex(package.InvalidPackage,'exact Excalidraw'):package.validate(self.root)
    def test_symlink_hidden_file_and_path_traversal_fail(self):
        secret=self.base/'test-secret-not-packable';secret.write_text('fixture')
        l=self.root/'symlink.txt';l.symlink_to(secret)
        with self.assertRaisesRegex(package.InvalidPackage,'symlink'): package.validate(self.root)
        l.unlink(); h=self.root/'.env';h.write_text('dummy')
        with self.assertRaisesRegex(package.InvalidPackage,'hidden'):package.validate(self.root)
        h.unlink(); self.m['icons']['32']='../not-ok.png';self.save()
        with self.assertRaisesRegex(package.InvalidPackage,'unsafe'):package.validate(self.root)
    def test_missing_script_and_permission_expansion_fail(self):
        path=self.root/'app.js';path.unlink()
        with self.assertRaisesRegex(package.InvalidPackage,'app.js'):package.validate(self.root)
        path.write_text('// fixture\n'); self.m['permissions'].append('tabs');self.save()
        with self.assertRaisesRegex(package.InvalidPackage,'permission expansion'):package.validate(self.root)
    def test_workspace_picker_must_not_be_web_accessible(self):
        self.m['web_accessible_resources'][0]['resources'].append('workspace-picker.html');self.save()
        with self.assertRaisesRegex(package.InvalidPackage,'only the split'):package.validate(self.root)
    def test_upgrade_keeps_extension_identity_and_toolbar_scope(self):
        for key,value in [('key','fixture'),('update_url','https://example.org/update.xml'),('host_permissions',['https://github.com/*']),('optional_permissions',['scripting','cookies']),('action',{'default_popup':'updates.html'})]:
            with self.subTest(key=key):
                contract=self.m.copy();self.m[key]=value;self.save()
                with self.assertRaises(package.InvalidPackage):package.validate(self.root)
                self.m=contract;self.save()
    def test_geometry_precedes_both_editor_bridges(self):
        cs=next(c for c in self.m['content_scripts'] if c['world']=='MAIN')
        cs['js'][0],cs['js'][1]=cs['js'][1],cs['js'][0];self.save()
        with self.assertRaisesRegex(package.InvalidPackage,'geometry'):package.validate(self.root)
        cs['js'][0],cs['js'][1]=cs['js'][1],cs['js'][0];self.save()
        (self.root/'editor-pane.html').write_text('<script src="editor-connections.js"></script><script src="editor-core.js"></script>')
        with self.assertRaisesRegex(package.InvalidPackage,'split editor'):package.validate(self.root)
    def test_mode_settings_stay_isolated_and_both_renderers_have_tools(self):
        for module in ('selection-mode.js','paper-settings.js','lens-session.js'):
            group=next(x for x in self.m['content_scripts'] if module in x['js'])
            items=group['js'];index=items.index(module)
            items.pop(index);self.save()
            with self.assertRaisesRegex(package.InvalidPackage,'isolated'):package.validate(self.root)
            items.insert(index,module);self.save()
        pane=self.root/'editor-pane.html';original=pane.read_text()
        for module in ('selection-mode.js','editor-interactions.js','editor-magnifier-caret.js','editor-selection-lens.js','editor-lasso.js','editor-paper.js'):
            tag=f'<script src="{module}"></script>'
            for other in ('',tag+tag):
                pane.write_text(original.replace(tag,other))
                with self.assertRaisesRegex(package.InvalidPackage,'split editor'):package.validate(self.root)
        pane.write_text(original)
    def test_organize_geometry_precedes_native_adapters_and_worker_is_not_public(self):
        p=self.root/'editor-pane.html';body=p.read_text();self.assertIn('editor-organize.js',body)
        p.write_text(body.replace('editor-scale.js','editor-organize.js').replace('editor-organize.js','editor-fit.js',1))
        with self.assertRaisesRegex(package.InvalidPackage,'split editor|geometry'):package.validate(self.root)
        p.write_text(body)
        worker=self.root/'organize-worker.js';save=worker.read_bytes();worker.unlink()
        with self.assertRaisesRegex(package.InvalidPackage,'organize-worker.js'):package.validate(self.root)
        worker.write_bytes(save)
        self.m['web_accessible_resources'][0]['resources'].append('organize-layout.js');self.save()
        with self.assertRaisesRegex(package.InvalidPackage,'web-accessible'):package.validate(self.root)
    def test_pdf_search_dependency_must_be_packaged(self):
        (self.root/'pdf-pane-search.mjs').unlink()
        with self.assertRaisesRegex(package.InvalidPackage,'pdf-pane-search.mjs'):package.validate(self.root)
    def test_pdf_contents_must_be_exact_not_just_self_consistent(self):
        vendor=self.root/'pdf-renderer-assets'
        (vendor/'LICENSE').write_bytes(b'changed upstream notice')
        with self.assertRaisesRegex(package.InvalidPackage,'PDF asset bytes'):package.validate(self.root)
        (vendor/'CONTENTS.sha256').write_bytes(b'new invented receipt')
        with self.assertRaisesRegex(package.InvalidPackage,'pinned upstream'):package.validate(self.root)
    def test_added_pdf_runtime_or_unlisted_file_is_rejected(self):
        (self.root/'pdf-renderer-assets'/'unlisted.js').write_text('// fixture')
        with self.assertRaisesRegex(package.InvalidPackage,'unlisted PDF asset'):package.validate(self.root)
    def test_private_drop_exact_frame_and_isolated_broker(self):
        cs=next(c for c in self.m['content_scripts'] if 'app.js' in c.get('js',[]))
        cs['js'].remove('workspace-drop-client.js');self.save()
        with self.assertRaisesRegex(package.InvalidPackage,'isolated gesture'):package.validate(self.root)
        cs['js'].insert(cs['js'].index('app.js'),'workspace-drop-client.js');self.save()
        (self.root/'workspace-drop.html').write_text('<script src="app.js"></script>')
        with self.assertRaisesRegex(package.InvalidPackage,'private file-drop frame'):package.validate(self.root)
    def test_extension_wide_worker_csp_must_reject_arbitrary_remote_connections(self):
        for altered in (None,{"extension_pages": "script-src 'self'; object-src 'self'; connect-src *"}):
            with self.subTest(altered=altered):
                self.m['content_security_policy']=altered;self.save()
                with self.assertRaisesRegex(package.InvalidPackage,'network CSP'):package.validate(self.root)
    def test_pdf_entry_and_isolated_broker_cannot_be_substituted(self):
        cs=next(c for c in self.m['content_scripts'] if 'app.js' in c.get('js',[]))
        cs['js'].remove('pdf-pane-client.js');self.save()
        with self.assertRaisesRegex(package.InvalidPackage,'isolated gesture'):package.validate(self.root)
        cs['js'].insert(cs['js'].index('workspace-drop-client.js'),'pdf-pane-client.js');self.save()
        (self.root/'pdf-pane.html').write_text('<script src="app.js"></script>')
        with self.assertRaisesRegex(package.InvalidPackage,'PDF frame'):package.validate(self.root)
    def test_remote_html_script_rejected(self):
        (self.root/'editor-pane.html').write_text('<script src="https://example.org/pkg.js"></script>')
        with self.assertRaisesRegex(package.InvalidPackage,'remote code'):package.validate(self.root)
if __name__=='__main__':unittest.main()
