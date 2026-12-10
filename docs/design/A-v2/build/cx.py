def lum(h):
    h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    c=[x/12.92 if x<=0.03928 else ((x+0.055)/1.055)**2.4 for x in c]
    return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]
def cr(a,b):
    la,lb=lum(a),lum(b); 
    if la<lb: la,lb=lb,la
    return (la+0.05)/(lb+0.05)
if __name__=="__main__":
    P=dict(bg='#EFF2EE',surface='#FBFCFA',ink='#16241F',ink2='#3B4B45',primary='#1E5B50',onp='#FFFFFF',accent='#F2B544')
    for a,b in [('ink','bg'),('ink','surface'),('ink2','bg'),('ink2','surface'),('onp','primary'),('primary','bg'),('primary','surface'),('ink','accent')]:
        print(a,b,round(cr(P[a],P[b]),2))
    S={'lost':('#8F1D2C','#FFFFFF','#8F1D2C'),'shelter':('#2B5F99','#FFFFFF','#2B5F99'),'community':('#B9A6D6','#16241F','#5B4584'),'sighted':('#F2B544','#16241F','#8A5B00'),'reunited':('#D9F0B0','#22380A','#4F7A17')}
    for k,(bg,fg,ring) in S.items():
        print(k,bg,'L=%.3f'%lum(bg),'text',round(cr(fg,bg),2),'fill/surface',round(cr(bg,'#FBFCFA'),2),'ring/surface',round(cr(ring,'#FBFCFA'),2),'ring/bg',round(cr(ring,'#EFF2EE'),2))
    for c in ['#6F8078','#76877F','#7B8C84','#66786F']:
        print('line',c,round(cr(c,'#EFF2EE'),2),round(cr(c,'#FBFCFA'),2))
    print('sel chip', round(cr('#16241F','#CFE5DC'),2), round(cr('#1E5B50','#CFE5DC'),2))
    print('prim dark on bar', round(cr('#1E5B50','#FBFCFA'),2))
