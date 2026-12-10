from lib import *
from cx import lum,cr
OUT='/tmp/claude-1000/s/988345906027/scratchpad/bakeoff/A2/project/'
def fmt(x): return ('%.2f'%x).replace('.',',')
T=F(700,15,1.3); S=F(500,14,1.3)
def sw(c,name,hexv,role,ring=False):
    r=f'box-shadow: inset 0 0 0 2px {LINE};' if ring else ''
    return f'<div style="display: flex; align-items: center; gap: 12px;"><span style="width: 40px; height: 40px; flex: none; border-radius: 14px; background: {c}; {r}"></span><div><div style="{T};">{name} {hexv}</div><div style="{S}; color: {INK2};">{role}</div></div></div>'
pal=''.join([
 sw(PR,'Eucalipto','#1E5B50','Primario. Blanco '+fmt(cr('#FFFFFF',PR))+':1'),
 sw(BG,'Cal','#EFF2EE','Fondo. Tinta '+fmt(cr(INK,BG))+':1',True),
 sw(SF,'Pared','#FBFCFA','Tarjetas y barras. Tinta '+fmt(cr(INK,SF))+':1',True),
 sw(INK,'Tinta de Monte','#16241F','Texto principal'),
 sw(INK2,'Tinta 2','#3B4B45','Texto secundario. '+fmt(cr(INK2,BG))+':1 sobre Cal'),
 sw(AC,'Sol de Tarde','#F2B544','Acento. Tinta '+fmt(cr(INK,AC))+':1')])
def strow(k):
    bg,fg,ring,lab=ST[k]
    return f'<div style="display: flex; align-items: center; gap: 10px;"><span style="width: 126px; flex: none;">{badge(k)}</span><div style="{S}; color: {INK2};">{bg} L {fmt(lum(bg))}<br>texto {fmt(cr(fg,bg))}:1</div></div>'
est=''.join(strow(k) for k in ['lost','shelter','community','sighted','reunited'])
def esc(n,t,lab,fam='Figtree',wt=700): return f'<div style="display: flex; align-items: baseline; justify-content: space-between;"><span style="font: {wt} {n}px/1.1 {fam},sans-serif;">{t}</span><span style="{S}; color: {INK2};">{lab}</span></div>'
escala=''.join([esc(36,'Toby','36/800 display','Gabarito',800),esc(28,'Buenas tardes','28/800 título','Gabarito',800),esc(24,'Vi un perrito','24/800 pantalla','Gabarito',800),esc(18,'Sin nombre','18/700 tarjeta','Gabarito',700),esc(16,'1,2 km hace 20 min','16/700 dato'),esc(14,'Cala Cala','14/600 meta (mínimo)')]).replace('font: 700 16px/1.1 Figtree','font: 700 16px/1.1 Figtree')
def tk(group,items):
    rows=''.join(f'<b>{a}</b> {b}<br>' for a,b in items)
    return f'<div><div style="{T}; margin-bottom: 2px;">{group}</div><div style="columns: 2; column-gap: 12px; {S}; line-height: 1.45;">{rows}</div></div>'
tokens=''.join([
 tk('Color',[('color.bg','#EFF2EE'),('color.surface','#FBFCFA'),('color.ink','#16241F'),('color.ink-2','#3B4B45'),('color.line','#6F8078'),('color.primary','#1E5B50'),('color.on-primary','#FFFFFF'),('color.accent','#F2B544'),('status.lost','#8F1D2C'),('status.sighted','#F2B544'),('status.shelter','#3C76B8'),('status.reunited','#D9F0B0'),('status.community','#A38BCB')]),
 tk('Radio',[('radius.sm','8'),('radius.md','14'),('radius.lg','20'),('radius.xl','28'),('radius.pill','999')]),
 tk('Espacio, escala 4',[('space.1','4'),('space.2','8'),('space.3','12'),('space.4','16'),('space.5','20'),('space.6','24')]),
 tk('Tipo',[('type.display','36/800'),('type.title','28/800'),('type.heading','24/800'),('type.card','18/700'),('type.body','16/700'),('type.meta','14/600')])])
card=f'''<div style="display: flex; gap: 12px; padding: 10px; border-radius: 20px; background: {SF}; {CARDSH}">{photo('toby',88)}<div style="flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 4px;"><div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;"><span style="{F(700,18,1.2,'Gabarito')};">Toby</span>{badge('lost')}</div><div style="display: flex; gap: 8px; {F(700,16,1.3)};"><span>1,2 km</span><span style="color: {INK2}; font-weight: 600;">hace 20 min</span></div><div style="{M if False else S}; font-weight: 600; color: {INK2};">Cala Cala</div></div></div>'''
H2=F(700,20,1.2,'Gabarito')
def h2(t,mt=0): return f'<h2 style="margin: {mt}px 0 4px; {H2};">{t}</h2>'
body=f'''<div style="display: flex; flex-direction: column; gap: 28px; padding: 36px 48px; height: 100%; box-sizing: border-box;">
<div style="display: flex; align-items: center; justify-content: space-between;"><div style="display: flex; align-items: center; gap: 18px;">{logo(64,'Isotipo de Clarita al Rescate')}<div style="{F(800,44,1,'Gabarito')}; color: {PR};">Clarita al Rescate</div></div>
<p style="margin: 0; max-width: 340px; text-align: right; {F(500,16,1.4)}; color: {INK2};">Luz de tarde sobre el valle, para que cada perrito vuelva a casa.</p></div>
<div style="flex: 1; min-height: 0; display: grid; grid-template-columns: 330px 330px 1fr; gap: 32px; align-items: start;">
<div style="display: flex; flex-direction: column; gap: 10px;">{h2('Paleta')}{pal}{h2('Estados: color, icono y texto',14)}{est}</div>
<div style="display: flex; flex-direction: column; gap: 10px;">{h2('Tipografía')}
<div style="display: flex; gap: 24px; align-items: baseline;"><div style="display: flex; align-items: baseline; gap: 8px;"><span style="font: 800 56px/1 Gabarito,sans-serif; color: {PR};">Aa</span><span style="{T};">Gabarito</span></div><div style="display: flex; align-items: baseline; gap: 8px;"><span style="font: 600 56px/1 Figtree,sans-serif; color: {PR};">Aa</span><span style="{T};">Figtree</span></div></div>
{escala}{h2('Botones',14)}{cta('Vi un perrito')}{sec('Compartir aviso')}{h2('Voz',14)}
<p style="margin: 0; {F(600,14,1.5)};">Frases cortas: "Ayúdalo a volver a casa."<br>Cero culpa: si pasó, ayudamos a buscar.<br>Esperanza con datos: "Toby fue visto a 1,2 km hace 20 min."</p></div>
<div style="display: flex; flex-direction: column; gap: 10px;">{h2('Tarjeta de aviso')}{card}{h2('Tokens',10)}<div style="display: flex; flex-direction: column; gap: 8px;">{tokens}</div></div>
</div></div>'''
s=head('Marca',1200,900,body)
open(OUT+'Marca.dc.html','w').write(s);print(len(s))
