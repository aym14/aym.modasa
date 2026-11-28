# -*- coding: utf-8 -*-
import io,json,os
HERE=os.path.dirname(os.path.abspath(__file__))
crit=json.load(io.open(HERE + '/crit-corpus.json',encoding='utf-8'))
CRIT_JS=",\n".join("  [%s, %s]"%(json.dumps(k,ensure_ascii=False), json.dumps(v,ensure_ascii=False)) for k,v in crit)
INTENT=["ચા-પાણી","સ્ટેશનરી","માંડળી ફી","દાન / સહયોગ"]
INTENT_JS="\n".join("  %s,"%json.dumps(x,ensure_ascii=False) for x in INTENT).rstrip(',')
EXPECT=[("પાર્ટી પસંદ કરો","select"),("લોગિન કરો","log in"),("સેવ કરો","save"),("ભાષા","language"),
        ("વિકલ્પ શોધો","option"),("સિંક થયું","sync"),("પાર્ટી લોગિન","login"),("વાતચીતો","conversation"),
        ("બાકી","outstanding"),("હપ્તો","instalment"),("જામીનદાર ઉમેરો","guarantor")]
EXPECT_JS="\n".join("  expect(%s, %s);"%(json.dumps(a,ensure_ascii=False),json.dumps(b)) for a,b in EXPECT)
SENTENCE="વસૂલાત કુલ અને દંડ બાકી"
NAME="રમઝાન ભાઈ સ્ટોર"
DATA=["રમઝાન","પ્રિદા નુસર","હલોલ કાઠી"]
DATA_JS=", ".join(json.dumps(x,ensure_ascii=False) for x in DATA)
tmpl=io.open(HERE + '/language.test.template.txt',encoding='utf-8').read()
out=tmpl.replace('__CRIT__',CRIT_JS).replace('__INTENT__',INTENT_JS).replace('__EXPECT__',EXPECT_JS)
out=out.replace('__SENTENCE__',json.dumps(SENTENCE,ensure_ascii=False)).replace('__NAME__',json.dumps(NAME,ensure_ascii=False))
out=out.replace('__DATA__',DATA_JS)
io.open(os.path.join(HERE,'..','i18n-language.test.cjs'),'w',encoding='utf-8').write(out)
print('written', len(out))
