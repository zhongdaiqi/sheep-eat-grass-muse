import re,sys
data=open(r'C:\Program Files (x86)\CocosDashboard\resources\cocos.asar','rb').read()
print('asar bytes',len(data))
for pat in [rb'https?://[A-Za-z0-9._~:/?#@!$&()*+,;=%-]+', rb'[A-Za-z0-9.-]+\.cocos\.com[A-Za-z0-9/._-]*']:
    urls=sorted(set(m.decode(errors='ignore') for m in re.findall(pat,data)))
    print('pattern',pat,'count',len(urls))
    for u in urls[:200]: print(u[:220])
