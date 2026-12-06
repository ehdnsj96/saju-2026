import quickjs, json, os, sys
os.chdir(os.path.join(os.path.dirname(__file__), '..'))
ctx = quickjs.Context()
ctx.eval("var window = globalThis;")
for f in ['vendor/lunar.js', 'content.js', 'saju.js']:
    ctx.eval(open(f, encoding='utf-8').read())

# syntax check app.js without executing
src = open('app.js', encoding='utf-8').read()
try:
    ctx.eval("new Function(%s)" % json.dumps(src))
    print('app.js syntax OK')
except Exception as e:
    print('app.js SYNTAX ERROR:', e); sys.exit(1)

# content checks
checks = """
(function(){
  var C = window.SajuContent, S = window.SajuCore, out = [];
  var gans = '甲乙丙丁戊己庚辛壬癸'.split('');
  gans.forEach(function(g){
    if(!C.DAY[g]) out.push('missing DAY '+g);
    var si = S.shiShen(g, '丙');
    if(!C.SIP[si]) out.push('missing SIP '+si);
    var sz = S.shiShen(g, '丁');
    if(!C.SIP[sz]) out.push('missing SIP zhi '+sz);
  });
  ['목','화','토','금','수'].forEach(function(e){
    if(!C.EL[e]) out.push('missing EL '+e);
    if(!C.FORTUNE[e]) out.push('missing FORTUNE '+e);
  });
  ['신강','중강','중화','중약','신약'].forEach(function(k){
    if(!C.STRENGTH_NOTE[k]) out.push('missing STRENGTH '+k);
  });
  [0,1,2].forEach(function(i){
    var c = S.analyze({name:'',gender:'M',calendar:'solar',year:1990+i,month:3,day:5,timeKey:'o'});
    c.months.forEach(function(m){
      if(!C.SIP[m.si]) out.push('missing month SIP '+m.si);
      if(!C.SIP_MONTH[m.si]) out.push('missing SIP_MONTH '+m.si);
    });
    c.keywords.forEach(function(k){ if(!k) out.push('empty keyword'); });
  });
  return out;
})()
"""
res = json.loads(ctx.eval("JSON.stringify(%s)" % checks))
print('content issues:', res if res else 'none')
