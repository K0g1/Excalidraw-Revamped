"""User gestures shared by the live installed suite and clearly labeled components."""
from live import eventually

def xy(ax,label,role):
    n=ax.find(label,role,9,True);i=n['backendDOMNodeId'];ax.c.send('DOM.scrollIntoViewIfNeeded',{'backendNodeId':i});q=ax.c.send('DOM.getBoxModel',{'backendNodeId':i})['model']['content'];return sum(q[::2])/4,sum(q[1::2])/4

def label_text(ax,name,role):
    n=ax.find(name,role);obj=ax.c.send('DOM.resolveNode',{'backendNodeId':n['backendDOMNodeId']})['object']['objectId']
    try:return ax.c.send('Runtime.callFunctionOn',{'objectId':obj,'functionDeclaration':'function(){return this.innerText || this.textContent;}', 'returnByValue':True})['result'].get('value','')
    finally:ax.c.send('Runtime.releaseObject',{'objectId':obj})

def shortcut_workflow(p,ax,reload_host=None):
    name='Focus the first visible element';control='Remap '+name
    def open_search():
        ax.click('Keyboard shortcuts','button',18);ax.click('Find a command',['textbox','searchbox']);p.keyboard.type(name);ax.find(control,'button')
    open_search();default=label_text(ax,control,'button');assert default
    ax.click(control,'button');p.keyboard.press('Alt+n');ax.find('Already assigned to Focus the next element.',['StaticText','status'],7,True)
    p.keyboard.press('Alt+8');bound=eventually(lambda:(x if (x:=label_text(ax,control,'button'))!=default and '8' in x else None),5)
    ax.click('Done','button')
    if reload_host:reload_host()
    open_search();assert label_text(ax,control,'button')==bound;ax.click('Reset '+name,'button');assert label_text(ax,control,'button')==default
    ax.click('Done','button')
    return {'original':default,'conflicting_chord_refused':'Alt+N','new_binding':bound,'restored':default,
            'retention':'full installed tab reload' if reload_host else 'dialog closed and reopened (component only)'}

def tab_workflow(p,ax,names,restore=None):
    def open_name(k):ax.click(k,'treeitem',8,True);p.keyboard.press('Enter');ax.find(k,'tab',6);p.wait_for_timeout(220)
    for n in names:open_name(n)
    def tabs():return [n for n in ax.names(['tab']) if n in names]
    initial=tabs();assert len(initial)==len(names),initial;last=initial[-1]
    ax.click(last,'tab',button='right');ax.click('Pin tab',['menuitem','button']);pinned=tabs();assert pinned[0]==last and set(pinned)==set(initial),pinned
    ax.click(last,'tab',button='right');ax.find('Unpin tab',['menuitem','button']);ax.click('Move tab right',['menuitem','button']);reordered=tabs();assert reordered[1]==last and reordered!=pinned,reordered
    if restore:
        restore();eventually(lambda:tabs()==reordered,12);ax.click(last,'tab',button='right');ax.find('Unpin tab',['menuitem','button']);p.keyboard.press('Escape')
    return {'initial':initial,'pinned_first':pinned,'reordered':reordered,'session_tested':bool(restore)}

def multiselect_drag(p,ax,first,second,target,verify):
    ax.click(first,'treeitem',8,True);p.keyboard.down('Control')
    try:ax.click(second,'treeitem',8,True)
    finally:p.keyboard.up('Control')
    def selected(n):
        return next((x['value']['value'] for x in ax.find(n,'treeitem',7,True).get('properties',[]) if x['name']=='selected'),False)
    assert selected(first) and selected(second),'Ctrl+click did not select both files'
    a,b=xy(ax,first,'treeitem'),xy(ax,target,'treeitem')
    p.mouse.move(*a);p.mouse.down()
    try:
        p.mouse.move(a[0]+12,a[1]+2,steps=5);p.mouse.move(*b,steps=14);p.mouse.move(b[0]+1,b[1]+1);p.wait_for_timeout(140)
    finally:p.mouse.up()
    # A real drag across directories changes disk paths and must be confirmed.
    ax.find('Move 2 items?', 'dialog')
    ax.click('Move','button')
    result=eventually(verify,11)
    return {'two_items_selected':True,'real_drag_and_drop':True,'result':result}
