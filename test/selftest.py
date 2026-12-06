import quickjs, json, sys, os
os.chdir(os.path.join(os.path.dirname(__file__), '..'))
ctx = quickjs.Context()
ctx.eval(open('vendor/lunar.js', encoding='utf-8').read())
ctx.eval(open('saju.js', encoding='utf-8').read())
cases = [
    dict(name='A', gender='M', calendar='solar', year=1996, month=10, day=7, timeKey='o'),
    dict(name='B', gender='F', calendar='solar', year=1993, month=3, day=21, timeKey='unknown'),
    dict(name='C', gender='M', calendar='lunar', year=1990, month=1, day=1, timeKey='ja_before'),
    dict(name='D', gender='F', calendar='solar', year=2026, month=2, day=4, timeKey='in'),
    dict(name='E', gender='M', calendar='solar', year=1988, month=8, day=8, timeKey='unknown'),
    dict(name='F', gender='F', calendar='solar', year=1975, month=12, day=31, timeKey='hae'),
]
for c in cases:
    r = ctx.eval("JSON.stringify(SajuCore.analyze(%s))" % json.dumps(c, ensure_ascii=False))
    d = json.loads(r)
    print(c['name'], d['solarDate'], '|', ' '.join(p.get('text', '--') for p in d['pillars']),
          '| 일간', d['dayGan'], '| 강약', d['strength']['label'], round(d['strength']['ratio'], 2),
          '| 용신', d['yong']['el'], '| 점수', d['scores'], '| kw', d['keywords'], '| 도화', d['seun']['dohwa'])
    print('   오행', d['elements']['pct2'], '| 세운', d['seun']['siGan'], d['seun']['siZhi'], d['seun']['relNotes'], 'relScore', d['seun']['relScore'])
    print('   월운', len(d['months']), [(m['label'], m['text'], m['score'], m['level']) for m in d['months']])

# compat
ca = json.loads(ctx.eval("JSON.stringify(SajuCore.analyze(%s))" % json.dumps(cases[0], ensure_ascii=False)))
cb = json.loads(ctx.eval("JSON.stringify(SajuCore.analyze(%s))" % json.dumps(cases[1], ensure_ascii=False)))
r = ctx.eval("JSON.stringify(SajuCore.compat(%s, %s))" % (json.dumps(ca), json.dumps(cb)))
cc = json.loads(r)
print('compat', cc['score'], cc['element'], cc['zhiNote'], cc['fillNote'], cc['yearNote'])
