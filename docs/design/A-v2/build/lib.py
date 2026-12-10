import re
BG='#EFF2EE';SF='#FBFCFA';INK='#16241F';INK2='#3B4B45';PR='#1E5B50';ONP='#FFFFFF';AC='#F2B544';LINE='#6F8078';SEL='#CFE5DC'
G="font-family:'Figtree',system-ui,sans-serif"
def F(w,s,lh,fam='Figtree'): return "font:%d %dpx/%s '%s',sans-serif"%(w,s,lh,fam)
def mini(b):
    def f(m):
        v=m.group(1)
        v=re.sub(r';\s+',';',v); v=re.sub(r':\s+',':',v); v=re.sub(r',\s+',',',v)
        return 'style="'+v.rstrip(';')+'"'
    return re.sub(r'style="([^"]*)"',f,b).replace("'Figtree'",'Figtree').replace("'Gabarito'",'Gabarito')
def head(title,w,h,body,extra=''):
    body=mini(body)
    return f'''<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&family=Gabarito:wght@600;700;800&display=swap">
<style>
body{{margin:0}}
a{{color:{PR}}}a:hover{{color:#154339}}
</style>
</helmet>
<div style="width: {w}px; height: {h}px; box-sizing: border-box; overflow: hidden; background: {BG}; color: {INK}; font-family: 'Figtree', system-ui, sans-serif; {extra}">
{body}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
renderVals() {{
return {{}};
}}
}}
</script>
</body>
</html>
'''
def ic(d,s=20,sw=2,col='currentColor',extra=''):
    return f'<svg width="{s}" height="{s}" viewBox="0 0 24 24" fill="none" stroke="{col}" stroke-width="{sw}" stroke-linecap="round" aria-hidden="true"{extra}>{d}</svg>'
I=dict(
 lost='<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/>',
 shelter='<path d="M3 11l9-8 9 8M5 9.5V20h14V9.5M10 20v-6h4v6"/>',
 sighted='<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
 reunited='<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/>',
 community='<path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8"/>',
 back='<path d="M15 5l-7 7 7 7"/>',cam='<path d="M4 8h3l2-3h6l2 3h3a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
 pin='<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0116 0z"/><circle cx="12" cy="10" r="3"/>',
 check='<path d="M5 12.5l4.5 4.5L19 7"/>',x='<path d="M6 6l12 12M18 6L6 18"/>',
 search='<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',clock='<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 share='<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.6M8.2 13.2l7.6 4.6"/>',
 flag='<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>',target='<circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
 shield='<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M12 8v5M12 16h.01"/>',
 send='<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>',info='<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5h.01"/>')
# estado: bg, texto, aro, icono, etiqueta
ST=dict(lost=('#8F1D2C','#FFFFFF','#8F1D2C','Perdido'),shelter=('#3C76B8','#FFFFFF','#234F85','En refugio'),
 community=('#A38BCB',INK,'#5B4584','Comunitario'),sighted=(AC,INK,'#8A5B00','Avistado'),reunited=('#D9F0B0','#22380A','#4F7A17','Reunido'))
def badge(k,big=False):
    bg,fg,ring,lab=ST[k]
    h,fs,isz,pad=(36,16,20,'0 12px 0 9px') if big else (28,14,16,'0 10px 0 8px')
    return f'<span style="display: inline-flex; align-items: center; gap: 6px; height: {h}px; padding: {pad}; border-radius: 8px; background: {bg}; color: {fg}; {'' if ring==bg else 'box-shadow: inset 0 0 0 2px '+ring+'; '}font: 700 {fs}px/1 \'Figtree\', sans-serif; white-space: nowrap;">{ic(I[k],isz,2.2)}{lab}</span>'
def pin(k,label,l,t):
    bg,fg,ring,_=ST[k]
    return f'<button type="button" aria-label="{label}" style="position: absolute; left: {l}%; top: {t}%; width: 44px; height: 44px; margin: -22px 0 0 -22px; padding: 0; border: 0; border-radius: 999px; background: {bg}; color: {fg}; display: flex; align-items: center; justify-content: center; box-shadow: {'' if ring==bg else 'inset 0 0 0 2px '+ring+', '}0 0 0 3px #FFFFFF;">{ic(I[k],20,2.2)}</button>'
# ---- perros
DOG=dict(
 toby=dict(b='#C98E52',e='#8A5A30',m='#EBCFA6',c='#E2B684',n='#2A1D12',es='drop',bg='#F3E3C8'),
 negro=dict(b='#2B2624',e='#171312',m='#4B413C',c='#3A322E',n='#0B0908',es='perk',bg='#E3E9E4',ring='#C98A2E',brow='#B9803F'),
 canela=dict(b='#DDA466',e='#B3733A',m='#F3DDB8',c='#F0D3A6',n='#2A1D12',es='half',bg='#E3EAEE'),
 manchado=dict(b='#F1ECE2',e='#7A4B25',e2='#2B2624',m='#FFFFFF',c='#FFFFFF',n='#2B2624',es='drop',bg='#F4E6CF',patch='#7A4B25'),
 marron=dict(b='#6E4527',e='#46290F',m='#B8926A',c='#8A5E3A',n='#1B120B',es='half',bg='#F2E7D3'))
EAR=dict(drop='M31 29C21 27 14 36 15 52c1 9 7 11 11 6 3-4 5-15 5-29z',perk='M32 33L21 10l21 12z',half='M31 30c-8-9-17-4-17 7 0 9 7 9 12 3z')
SZ=dict(s=.8,m=1,l=1.12)
def dog(k,size='m',collar=None,sun=False,label=None,bg=None,lite=False):
    d=DOG[k];s=SZ[size]
    a=f'role="img" aria-label="{label}"' if label else 'aria-hidden="true"'
    o=f'<svg viewBox="0 0 96 96" width="100%" height="100%" preserveAspectRatio="xMidYMax meet" {a}><rect x="-99" y="-99" width="300" height="300" fill="{bg or d["bg"]}"/>'
    if sun: o+=f'<circle cx="78" cy="18" r="16" fill="{AC}" opacity=".45"/>'
    o+=(f'<g transform="translate(48 96)scale({s})translate(-48-96)">' if s!=1 else '<g>')
    e=EAR[d['es']]
    o+=f'<path d="M12 96c2-20 14-27 36-27s34 7 36 27z" fill="{d["b"]}"/>'+('' if lite else f'<path d="M34 96c1-12 6-18 14-18s13 6 14 18z" fill="{d["c"]}"/>')
    if collar: o+=f'<path d="M31 70q17 9 34 0l1.5 6q-18.500 9-37 0z" fill="{collar}"/><circle cx="48" cy="81" r="3.500" fill="{AC}"/>'
    o+=f'<path d="{e}" fill="{d["e"]}"/><path d="{e}" transform="matrix(-1 0 0 1 96 0)" fill="{d.get("e2",d["e"])}"/>'
    o+=f'<ellipse cx="48" cy="44" rx="20" ry="19" fill="{d["b"]}"/>'
    if 'patch' in d: o+=f'<ellipse cx="38" cy="41" rx="9" ry="10" fill="{d["patch"]}"/>'
    o+=f'<ellipse cx="48" cy="54" rx="11.500" ry="9" fill="{d["m"]}"/><path d="M42.500 48.500q5.500-3.500 11 0q0 4-5.500 5.500q-5.500-1.500-5.500-5.500z" fill="{d["n"]}"/>'+('' if lite else f'<path d="M48 54v3.500M42 58.500q6 4.500 12 0" stroke="{d["n"]}" stroke-width="1.800" fill="none" stroke-linecap="round"/>')
    for x in (38,58):
        if 'ring' in d: o+=f'<circle cx="{x}" cy="41" r="4" fill="{d["ring"]}"/>'
        o+=f'<circle cx="{x}" cy="41" r="2.800" fill="#1E1512"/>'+('' if lite else f'<circle cx="{x+1}" cy="40" r=".9" fill="#FFFFFF"/>')
    if 'brow' in d: o+=f'<circle cx="38" cy="34" r="1.800" fill="{d["brow"]}"/><circle cx="58" cy="34" r="1.800" fill="{d["brow"]}"/>'
    o+='</g></svg>'
    return o.replace('.500','.5').replace('.800','.8').replace('.100','.1')
def photo(k,sz,size='m',**kw):
    kw.setdefault('lite',True)
    return f'<div style="width: {sz}px; height: {sz}px; flex: none; border-radius: 14px; overflow: hidden;">{dog(k,size,**kw)}</div>'
LOGO='<rect width="48" height="48" rx="14" fill="#1E5B50"/><path d="M13 26a11 11 0 0122 0z" fill="#F2B544"/><path d="M24 8v3M12.5 12.5l2.2 2.2M35.5 12.5l-2.2 2.2" stroke="#F2B544" stroke-width="2" stroke-linecap="round"/><g fill="#FFFFFF"><circle cx="17.5" cy="32.5" r="2"/><circle cx="24" cy="31" r="2"/><circle cx="30.5" cy="32.5" r="2"/><ellipse cx="24" cy="38" rx="5" ry="3.5"/></g>'
def logo(s,label=None):
    a=f'role="img" aria-label="{label}"' if label else 'aria-hidden="true"'
    return f'<svg width="{s}" height="{s}" viewBox="0 0 48 48" {a}>{LOGO}</svg>'
CARDSH='box-shadow: 0 6px 16px -8px rgba(30,91,80,.3);'
BARSH='box-shadow: 0 -10px 28px -6px rgba(30,91,80,.18);'
def cta(label,icon=None,h=56):
    i=ic(I[icon],22) if icon else ''
    return f'<button type="button" style="height: {h}px; border: 0; border-radius: 999px; background: {PR}; color: {ONP}; display: flex; align-items: center; justify-content: center; gap: 10px; {F(700,18,1,"Gabarito")}; width: 100%;">{i}{label}</button>'
def sec(label,icon=None,flex=None):
    i=ic(I[icon],18) if icon else ''
    return f'<button type="button" style="{flex or "width: 100%;"} height: 48px; padding: 0 12px; border: 0; border-radius: 999px; background: {SF}; color: {INK}; box-shadow: inset 0 0 0 2px {PR}; display: flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap; {F(600,15,1)};">{i}{label}</button>'
def back(extra=''):
    return f'<button type="button" aria-label="Volver" style="width: 44px; height: 44px; flex: none; border: 0; border-radius: 999px; background: {SF}; color: {INK}; box-shadow: inset 0 0 0 2px {LINE}; display: flex; align-items: center; justify-content: center; {extra}">{ic(I["back"],22)}</button>'
