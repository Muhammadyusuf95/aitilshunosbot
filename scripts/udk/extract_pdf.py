import re,json,collections
pages=open('udk.txt',encoding='utf8').read().split('\f')
ent_re=re.compile(r'^(\s{0,3})(\S+)(\s{2,})(\S.*)$')
HDR={'Махсус аниқловчилар','Махсус аниқловчилар:'}
def parse(lo,hi,kind):
    ents=[];cur=None;col=0
    for pi in range(lo,hi):
        for ln in pages[pi].split('\n'):
            if not ln.strip() or re.fullmatch(r'\s*\d{1,3}\s*',ln): continue
            m=ent_re.match(ln)
            code=m.group(2) if m else None
            ok=False
            if m and m.start(4)<=24:
                if kind=='main': ok=bool(re.match(r'^\d',code)) 
                else: ok=bool(re.match(r'^[\(\"=\-\d]',code)) and bool(re.search(r'\d',code))
            if ok:
                cur={'code':code,'text':m.group(4).strip(),'page':pi,'note':[]}
                col=m.start(4); ents.append(cur)
            elif cur is not None:
                s=ln.strip()
                ind=len(ln)-len(ln.lstrip())
                if s in HDR or s.startswith('Жадвал'): cur=None if s in HDR else cur; continue
                if abs(ind-col)<=1 and not cur['note']:
                    cur['text']+=' '+s
                else:
                    cur['note'].append(s)
    return ents
main=parse(78,283,'main')
aux=parse(10,77,'aux')
print(len(main),len(aux))
json.dump({'main':main,'aux':aux},open('udk_raw2.json','w',encoding='utf8'),ensure_ascii=False)
bad=[e for e in main if not re.fullmatch(r"[\d\.,/’'`\-:+\(\)=\"\[\]А-Яа-я]+",e['code'])]
print('odd main codes',len(bad),[b['code'] for b in bad[:20]])
print(collections.Counter(e['code'][0] for e in main))
for c in ['81','811','811.512.133','81’34','81’373.7','821.512.133','82-1','004.01','639.1.052']:
    print(c,[ (e['text'][:50],e['page']) for e in main if e['code']==c][:2])
