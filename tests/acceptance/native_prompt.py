#!/usr/bin/python3
"""Confirm only a recognized Chrome File System Access prompt in a disposable Xvfb.

This is test driver code, never extension code. Refuses to act outside a CI run
and will not approve a different permission/password/extension-install dialog.
Prints only status and the matching label; never a desktop inventory.
"""
import os,re,sys
if os.environ.get('GITHUB_ACTIONS')!='true' or not os.environ.get('DISPLAY'):
    sys.exit(3)
try: import pyatspi as at
except ImportError:sys.exit(3)
chrome=re.compile(r'(?:chrome|chromium)',re.I)
file_words=re.compile(r'(?:view|edit|write|read|save|change|open|access).{0,110}\b(?:files?|folder|directory)\b|(?:files?|folder|directory).{0,110}(?:view|edit|write|read|save|access|share)',re.I)
allow=re.compile(r'^(?:view files|edit files|allow (?:this time|once|while visiting|editing|access|on every visit)|allow|select folder|grant access)$',re.I)
exclude=re.compile(r'password|install extension|sync|camera|microphone|location|notifications?|clipboard|sign in|payment',re.I)

def children(n):
    try:return [n.getChildAtIndex(i) for i in range(min(180,n.childCount)) if n.getChildAtIndex(i) is not None]
    except Exception:return []
def name(n):
    try:return str(n.name or '').strip()
    except Exception:return ''
def role(n):
    try:return n.getRoleName()
    except Exception:return ''
def subtree(n,depth,limit=110):
    q=[(n,0)];out=[]
    while q and len(out)<limit:
        item,d=q.pop(0);out.append(item)
        if d<depth:q.extend((k,d+1) for k in children(item))
    return out
desk=at.Registry.getDesktop(0)
for app in children(desk):
    if not chrome.search(name(app)): continue
    for node in subtree(app,10,620):
        label=name(node);r=role(node)
        if not allow.fullmatch(label) or r not in ('push button','button'):continue
        try:
            if not node.getState().contains(at.STATE_SHOWING) or not node.getState().contains(at.STATE_ENABLED): continue
            parent=node.parent
        except Exception:continue
        # Never act on a similarly named webpage button. Only a browser dialog,
        # alert or bubble located above a document region can qualify.
        inside_web=False;chosen=False
        for _ in range(7):
            if parent is None:break
            pr=role(parent)
            if pr in ('document web','document frame','web area'):inside_web=True;break
            nearby=subtree(parent,4,55);words=' '.join(name(x) for x in nearby if name(x))[:1800]
            if pr in ('alert','dialog','panel','section','filler','grouping') and file_words.search(words) and not exclude.search(words) and ('cancel' in words.lower() or 'allow' in words.lower() or 'don’t allow' in words.lower() or 'block' in words.lower()):
                chosen=True;break
            parent=parent.parent
        if inside_web or not chosen:continue
        # A clicked control must belong to Chrome UI, not an embedded webpage.
        p=node
        while p is not None and role(p) not in ('application','desktop frame'):
            if role(p) in ('document web','document frame','web area'):inside_web=True;break
            p=p.parent
        if inside_web:continue
        try:
            action=node.queryAction(); allowed_index=next((i for i in range(action.nActions) if action.getName(i).lower() in ('click','press','activate')),None)
            if allowed_index is not None and action.doAction(allowed_index):print('Confirmed file picker permission via browser UI:',label);sys.exit(0)
        except Exception:continue
sys.exit(2)
