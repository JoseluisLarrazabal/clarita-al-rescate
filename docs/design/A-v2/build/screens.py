from lib import *
OUT='/tmp/claude-1000/s/988345906027/scratchpad/bakeoff/A2/project/'
def w(n,s): open(OUT+n,'w').write(s); print(n,len(s))
D=F(700,16,1.3); H=F(600,16,1.3); M=F(600,14,1.3)
# ---------- MAIN
def card_main(k,name,st,km,ago,zona,size='m',collar=None):
    return f'''<a href="#" style="display: flex; gap: 12px; padding: 10px; border-radius: 20px; background: {SF}; color: {INK}; text-decoration: none; {CARDSH}">
{photo(k,88,size,collar=collar)}
<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 4px;">
<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;"><h3 style="margin: 0; {F(700,18,1.2,'Gabarito')};">{name}</h3>{badge(st)}</div>
<div style="display: flex; gap: 8px; {D}"><span>{km}</span><span style="font-weight: 600; color: {INK2};">{ago}</span></div>
<div style="{M}; color: {INK2};">{zona}</div>
</div></a>'''
map_svg=f'<svg width="100%" height="100%" viewBox="0 0 358 208" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="358" height="208" fill="#DCE7E1"/><rect x="196" y="112" width="116" height="64" rx="12" fill="#BFD7C8"/><path d="M0 196L358 36" stroke="#FBFCFA" stroke-width="14"/><path d="M110 0v208M250 0v208M0 70h358M0 150h358" stroke="#FBFCFA" stroke-width="7"/></svg>'
main=f'''<div style="display: flex; flex-direction: column; height: 100%;">
<div style="display: flex; align-items: center; justify-content: space-between; padding: 20px 16px 0;">
<div><h1 style="margin: 0; {F(800,28,1.1,'Gabarito')};">Buenas tardes</h1><p style="margin: 4px 0 0; {F(500,16,1.3)}; color: {INK2};">Ayuda a un perrito a volver a casa.</p></div>
{logo(44,'Clarita al Rescate')}
</div>
<div style="position: relative; flex: 1; min-height: 0; margin: 12px 16px 0; border-radius: 20px; overflow: hidden; background: #DCE7E1;">
{map_svg}
{pin('lost','Toby, Perdido, a 1,2 km',30,38)}
{pin('sighted','Perro sin nombre, Avistado, a 450 m',62,30)}
{pin('shelter','Canela, En refugio, a 2,8 km',80,64)}
{pin('reunited','Luna, Reunida, a 1,9 km',16,66)}
<button type="button" aria-label="Centrar en mi ubicación" style="position: absolute; top: 8px; right: 8px; width: 44px; height: 44px; border: 0; border-radius: 999px; background: {SF}; color: {PR}; box-shadow: inset 0 0 0 2px {LINE}; display: flex; align-items: center; justify-content: center;">{ic(I['target'],22)}</button>
<div style="position: absolute; left: 10px; bottom: 10px; height: 36px; padding: 0 12px; border-radius: 999px; background: {SF}; display: flex; align-items: center; gap: 6px; {F(600,14,1)};">{ic(I['pin'],16,2,PR)}Cala Cala y alrededores</div>
</div>
<div style="display: flex; align-items: center; justify-content: space-between; height: 48px; margin: 4px 16px 0;"><h2 style="margin: 0; {F(700,18,1.2,'Gabarito')};">Cerca de ti</h2><a href="#" style="display: flex; align-items: center; height: 44px; {F(700,16,1)}; text-decoration: underline;">Ver todos</a></div>
<div style="display: flex; flex-direction: column; gap: 10px; padding: 0 16px;">
{card_main('toby','Toby','lost','1,2 km','hace 20 min','Cala Cala','m','#2B5F99')}
{card_main('manchado','Sin nombre','sighted','450 m','hace 35 min','Queru Queru','s')}
{card_main('canela','Canela','shelter','2,8 km','hace 3 h','Sarco','l')}
</div>
<div style="margin-top: 12px; padding: 12px 16px 16px; display: flex; flex-direction: column; gap: 10px; border-radius: 28px 28px 0 0; background: {SF}; {BARSH}">
{cta('Vi un perrito','cam')}
<div style="display: flex; gap: 10px;">{sec('Buscar con foto',None,'flex: 1;')}{sec('Perdí a mi perrito',None,'flex: 1;')}</div>
</div>
</div>'''
w('Main.dc.html',head('Inicio',390,844,main))
# ---------- AVISTAR
def chip(t,on=False,sw=None):
    sh=f'inset 0 0 0 2px {PR}' if on else f'inset 0 0 0 2px {LINE}'
    bg=SEL if on else SF
    s=f'<span style="width: 16px; height: 16px; flex: none; border-radius: 999px; background: {sw}; box-shadow: inset 0 0 0 1.5px {INK};"></span>' if sw else ''
    c=ic(I['check'],16,3,PR) if on else ''
    return f'<button type="button" aria-pressed="{"true" if on else "false"}" style="height: 44px; padding: 0 16px; border: 0; border-radius: 999px; background: {bg}; color: {INK}; box-shadow: {sh}; display: inline-flex; align-items: center; gap: 8px; {F(700 if on else 600,16,1)};">{c}{s}{t}</button>'
def grp(i,t,chips):
    return f'<div role="group" aria-labelledby="g{i}" style="margin-top: 14px;"><p id="g{i}" style="margin: 0 0 8px; {F(700,16,1.3)};">{t}</p><div style="display: flex; flex-wrap: wrap; gap: 8px;">{chips}</div></div>'
av=f'''<div style="display: flex; flex-direction: column; height: 100%;">
<div style="flex: 1; min-height: 0; padding: 20px 16px 0;">
<div style="display: flex; align-items: center; gap: 12px;">{back()}<div><h1 style="margin: 0; {F(800,24,1.1,'Gabarito')};">Vi un perrito</h1><p style="margin: 2px 0 0; {F(500,16,1.3)}; color: {INK2};">Tres toques y listo.</p></div></div>
<div style="position: relative; height: 208px; margin-top: 14px; border-radius: 20px; overflow: hidden;">{dog('negro','m',label='Foto tomada: perro negro mediano sin collar')}
<button type="button" style="position: absolute; right: 10px; bottom: 10px; height: 44px; padding: 0 14px; border: 0; border-radius: 999px; background: {SF}; color: {INK}; box-shadow: inset 0 0 0 2px {LINE}; display: flex; align-items: center; gap: 6px; {F(600,15,1)};">{ic(I['cam'],18)}Cambiar foto</button></div>
<div style="margin-top: 14px;"><label for="ubi" style="display: block; margin-bottom: 6px; {F(700,16,1.3)};">Ubicación detectada</label>
<div style="position: relative;"><span style="position: absolute; left: 14px; top: 14px; color: {PR};">{ic(I['pin'],22)}</span><input id="ubi" type="text" value="Av. América y Pando, Cala Cala" style="box-sizing: border-box; width: 100%; height: 50px; padding: 0 14px 0 46px; border: 0; border-radius: 14px; background: {SF}; color: {INK}; box-shadow: inset 0 0 0 2px {LINE}; {F(600,16,1)};"></div>
<p style="margin: 6px 0 0; {F(500,14,1.4)}; color: {INK2};">En el aviso solo se verá la zona aproximada.</p></div>
{grp(1,'Tamaño',chip('Pequeño')+chip('Mediano',True)+chip('Grande'))}
{grp(2,'Color',chip('Café',sw='#6E4527')+chip('Negro',True,'#2B2624')+chip('Canela',sw='#DDA466')+chip('Blanco',sw='#FFFFFF')+chip('Manchado',sw='#B9A58F'))}
{grp(3,'¿Tiene collar?',chip('Sí')+chip('No',True)+chip('No sé'))}
</div>
<div style="padding: 12px 16px 20px; border-radius: 28px 28px 0 0; background: {SF}; {BARSH}">{cta('Publicar avistamiento')}</div>
</div>'''
w('Avistar.dc.html',head('Vi un perrito',390,844,av))
# ---------- COINCIDENCIAS
def cand(k,sim,name,st,km,ago,zona,sel,size='m'):
    shadow=f'inset 0 0 0 3px {PR}, 0 8px 20px -8px rgba(30,91,80,.28)' if sel else f'inset 0 0 0 2px {LINE}'
    tick=f'<span style="position: absolute; left: 6px; top: 6px; width: 28px; height: 28px; border-radius: 999px; background: {PR}; color: {ONP}; display: flex; align-items: center; justify-content: center;">{ic(I["check"],18,3)}</span>' if sel else ''
    simc=PR if sim=='Muy parecido' else INK2
    return f'''<div role="radio" aria-checked="{"true" if sel else "false"}" tabindex="0" style="display: flex; gap: 12px; padding: 10px; border-radius: 20px; background: {SF}; box-shadow: {shadow};">
<div style="position: relative; width: 96px; flex: none;"><div style="width: 96px; height: 124px; border-radius: 14px; overflow: hidden;">{dog(k,size,lite=True)}</div>{tick}</div>
<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px;">
<div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;"><h2 style="margin: 0; {F(700,18,1.2,'Gabarito')};">{name}</h2>{badge(st)}</div>
<div style="{F(700,16,1.3)}; color: {simc};">{sim}</div>
<div style="display: flex; align-items: flex-end; justify-content: space-between; gap: 6px; margin-top: auto;"><div><div style="display: flex; gap: 8px; {F(700,15,1.3)};"><span>{km}</span><span style="color: {INK2};">{ago}</span></div><div style="{M}; color: {INK2};">{zona}</div></div>
<button type="button" style="height: 44px; padding: 0 14px; border: 0; border-radius: 999px; background: {SF}; color: {INK}; box-shadow: inset 0 0 0 2px {LINE}; display: flex; align-items: center; gap: 4px; {F(600,15,1)};">{ic(I['x'],16,2.4)}No es</button></div>
</div></div>'''
co=f'''<div style="display: flex; flex-direction: column; height: 100%;">
<div style="flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; padding: 20px 16px 0;">
<div style="display: flex; align-items: center; gap: 12px;">{back()}<h1 style="margin: 0; {F(800,24,1.1,'Gabarito')};">Se parecen a tu foto</h1></div>
<div style="display: flex; align-items: center; gap: 12px; padding: 8px 10px; border-radius: 20px; background: {SF}; {CARDSH}">{photo('toby',48,label='Tu foto: perro dorado con orejas caídas')}
<div style="flex: 1; min-width: 0;"><div style="{F(700,16,1.3)};">Tu foto</div><div style="{M}; color: {INK2};">Buscando cerca de Cala Cala</div></div>
<button type="button" style="height: 44px; padding: 0 14px; border: 0; border-radius: 999px; background: {SF}; color: {INK}; box-shadow: inset 0 0 0 2px {LINE}; {F(600,15,1)};">Cambiar</button></div>
<div style="display: flex; align-items: flex-start; gap: 10px; padding: 12px 14px; border-radius: 16px; background: #E1EDE7; box-shadow: inset 0 0 0 2px #9FB8AD;">{ic(I['info'],22,2,PR,' style="flex: none; margin-top: 1px;"')}
<div><div style="{F(700,16,1.3)};">La app sugiere, tú decides.</div><div style="{F(500,14,1.4)}; color: {INK2};">Confirma solo si estás seguro.</div></div></div>
<div role="radiogroup" aria-label="Perritos parecidos" style="display: flex; flex-direction: column; gap: 10px;">
{cand('toby','Muy parecido','Sin nombre','sighted','450 m','hace 35 min','Queru Queru',True)}
{cand('canela','Parecido','Canela','shelter','2,8 km','hace 3 h','Sarco',False,'s')}
{cand('marron','Parecido','Sin nombre','sighted','6,1 km','hace 1 día','Tiquipaya',False,'l')}
</div></div>
<div style="padding: 10px 16px 16px; border-radius: 28px 28px 0 0; background: {SF}; {BARSH}"><p style="margin: 0 0 8px; text-align: center; {F(500,14,1.3)}; color: {INK2};">Elegido: Sin nombre, Queru Queru, a 450 m</p>{cta('Es él','check')}</div>
</div>'''
w('Coincidencias.dc.html',head('Coincidencias',390,844,co))
# ---------- DETALLE
def seña(a,b): return f'<div><div style="{M}; color: {INK2};">{a}</div><div style="{H};">{b}</div></div>'
de=f'''<div style="display: flex; flex-direction: column; height: 100%;">
<div style="position: relative; height: 250px; flex: none; border-radius: 0 0 28px 28px; overflow: hidden;">{dog('toby','l','#2B5F99',True,'Foto 1 de 3 de Toby: perro dorado mediano con collar azul')}
{back('position: absolute; top: 16px; left: 16px; box-shadow: none;')}
<div role="img" aria-label="Foto 1 de 3" style="position: absolute; left: 0; right: 0; bottom: 12px; display: flex; justify-content: center; gap: 6px;"><span style="width: 22px; height: 8px; border-radius: 999px; background: {INK};"></span><span style="width: 8px; height: 8px; border-radius: 999px; background: {INK}; opacity: .4;"></span><span style="width: 8px; height: 8px; border-radius: 999px; background: {INK}; opacity: .4;"></span></div></div>
<div style="flex: 1; min-height: 0; padding: 14px 20px 0;">
<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px;"><h1 style="margin: 0; {F(800,36,1.1,'Gabarito')};">Toby</h1>{badge('lost',True)}</div>
<div style="margin-top: 6px; display: flex; align-items: center; gap: 8px; {F(700,18,1.3)};">{ic(I['clock'],20,2,PR)}Visto hace 20 min, a 1,2 km</div>
<div style="margin-top: 4px; display: flex; align-items: center; gap: 8px; {H}; color: {INK2};">{ic(I['pin'],20,2,PR)}Zona aproximada: Cala Cala</div>
<div style="margin: 2px 0 0 28px; {F(500,14,1.4)}; color: {INK2};">Por seguridad, nunca mostramos la dirección exacta.</div>
<div style="margin-top: 12px; padding: 12px 14px; border-radius: 20px; background: {SF}; {CARDSH}"><h2 style="margin: 0 0 8px; {F(700,18,1.2,'Gabarito')};">Señas</h2>
<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px;">{seña('Tamaño','Mediano')}{seña('Color','Café dorado')}{seña('Collar','Azul, con chapita')}{seña('Seña particular','Oreja izquierda caída')}</div></div>
<div style="margin-top: 12px; display: flex; align-items: flex-start; gap: 10px; padding: 10px 14px; border-radius: 16px; background: #FFF1CF; box-shadow: inset 0 0 0 2px #8A5B00;">{ic(I['shield'],24,2,'#6B4500',' style="flex: none; margin-top: 1px;"')}<div style="{F(500,14,1.4)};"><b>Nunca pagues por adelantado</b> para recuperar a tu perrito. Si te piden dinero, repórtalo.</div></div>
</div>
<div style="padding: 12px 16px 16px; display: flex; flex-direction: column; gap: 6px; border-radius: 28px 28px 0 0; background: {SF}; {BARSH}">
{cta('Solicitar contacto','send')}
<p style="margin: 0; text-align: center; {F(500,14,1.3)}; color: {INK2};">Si el dueño acepta, te comparte su WhatsApp.</p>
<div style="display: flex; gap: 10px;">{sec('Compartir aviso','share','flex: 1;')}<button type="button" style="height: 48px; padding: 0 18px; border: 0; border-radius: 999px; background: transparent; color: {INK}; display: flex; align-items: center; gap: 8px; {F(600,15,1)};">{ic(I['flag'],18)}Reportar</button></div>
</div></div>'''
w('Detalle.dc.html',head('Detalle del aviso',390,844,de))
