"""렌더 문자열 검사 — 잠금 카드 훅·블러가 실제 계산값으로 채워지는지 확인.

app.js는 DOM이 필요하므로, 부팅을 보류시키는 최소 스텁을 두고
window.__saju.html()로 렌더 결과 문자열만 받아 검사한다.
"""
import json, os, re, sys
import quickjs

os.chdir(os.path.join(os.path.dirname(__file__), '..'))
ctx = quickjs.Context()
ctx.eval("""
var window = globalThis;
var document = {
  readyState: 'loading',
  addEventListener: function(){},
  getElementById: function(){ return null; },
  querySelectorAll: function(){ return []; },
  querySelector: function(){ return null; },
  createElement: function(){ return { style:{}, classList:{ add:function(){}, remove:function(){}, toggle:function(){} } }; },
  body: { appendChild: function(){}, style:{} }
};
var localStorage = { getItem:function(){ return null; }, setItem:function(){}, removeItem:function(){} };
var navigator = {};
var location = { origin:'https://ehdnsj96.github.io', pathname:'/saju-2026/' };
globalThis.document = document; globalThis.localStorage = localStorage;
globalThis.navigator = navigator; globalThis.location = location;
""")
for f in ['vendor/lunar.js', 'content.js', 'saju.js', 'app.js']:
    ctx.eval(open(f, encoding='utf-8').read())

A = dict(name='테스트', gender='M', calendar='solar', year=1996, month=10, day=7, timeKey='o')
B = dict(name='상대', gender='F', calendar='solar', year=1993, month=3, day=21, timeKey='unknown')
C = dict(name='', gender='F', calendar='solar', year=1988, month=8, day=8, timeKey='unknown')

cases = [('solo1', A, None), ('solo2', C, None), ('couple', A, B)]
problems = []
for label, pa, pb in cases:
    js = "window.__saju.html(%s, %s)" % (json.dumps(pa, ensure_ascii=False), json.dumps(pb, ensure_ascii=False) if pb else 'null')
    html = ctx.eval(js)
    if not isinstance(html, str):
        problems.append(label + ': 렌더 결과가 문자열이 아님')
        continue
    open('/tmp/render_%s.html' % label, 'w', encoding='utf-8').write(html)

    checks = {
        'paid cards == 5': html.count('class="paid-card') == 5,
        'blur blocks == 5': html.count('class="paid-blur"') == 5,
        'hook facts == 5': html.count('class="hk-fact"') == 5,
        'hook bombs == 5': html.count('class="hk-bomb"') == 5,
        'no undefined': 'undefined' not in html,
        'no NaN': 'NaN' not in html,
        'no [object': '[object' not in html,
    }
    for name, ok in checks.items():
        if not ok:
            problems.append(label + ': ' + name)
    # 훅 문장이 실제로 길이를 갖는지
    hooks = re.findall(r'<p class="hk-bomb">(.+?)</p>', html, re.S)
    for i, h in enumerate(hooks):
        if len(re.sub('<[^>]+>', '', h)) < 25:
            problems.append('%s: hook %d too short' % (label, i + 1))
    print(label, 'len', len(html), '| hooks', len(hooks), '| cards', html.count('paid-card'))

if problems:
    print('PROBLEMS:')
    for p in problems:
        print(' -', p)
    sys.exit(1)
print('render OK')
