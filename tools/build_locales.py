"""Build maintained locale dictionaries and Chrome metadata from reviewed TSV.
pt_PT and zh_TW are separate checked-in dictionaries. Regional derivation is
a build-time aid only; the runtime makes no external translation calls.
"""
import csv, json, pathlib, re, subprocess
root=pathlib.Path(__file__).resolve().parents[1]
local=root/'src/i18n/locales'
langs=['en','es','fr','de','pt_BR','zh_CN','ru']
data={lang:{} for lang in langs}
with open(root/'src/i18n/phrases.tsv') as src:
    for i,row in enumerate(csv.reader(src,delimiter='\t'),1):
        assert len(row)==7, (i,len(row),row[:1])
        key=row[0].strip()
        assert key not in data['en'], (i,key)
        for lang,value in zip(langs,row):
            value=value.strip()
            assert value,(i,lang)
            assert sorted(re.findall(r'\{\w+\}',key))==sorted(re.findall(r'\{\w+\}',value)), (i,lang,key,value)
            data[lang][key]=value
EN_DISPLAY_OVERRIDES={
    'summary.species.plural':'Species',
    'summary.higher.plural':'Higher-rank',
    'water.pref':'Pref',
    'water.spawn':'Spawn',
    'water.limit':'Limit',
    'water.upper':'Upper limit',
}
for key,value in EN_DISPLAY_OVERRIDES.items():
    if key in data['en']:
        data['en'][key]=value
# Exact rank code aliases — descriptors only, not scientific data.
for lang in langs:
    for rank in ['Species','Genus','Family','Order']:
        for key in [rank.lower(),rank.upper()]:
            data[lang][key] = key if lang=='en' else data[lang][rank]
# Derive European Portuguese with reviewed orthography and terminology substitutions.
pt_pairs=[('gênero','género'),('Gênero','Género'),('taxonôm','taxonóm'),('taxôn','taxón'),('táxons','táxones'),('sinônimo','sinónimo'),('Sinônimo','Sinónimo'),('usuário','utilizador'),('aceito','aceite'),('aceita','aceite'),('Aceito','Aceite'),('Baixar','Descarregar'),('baixar','descarregar'),('baixado','descarregado'),('baixadas','descarregadas'),('tela','ecrã'),('seção','secção'),('Seção','Secção'),('selecionad','selecionad'),('aba','separador'),('Aba','Separador'),('site','sítio'),('Site','Sítio'),('arquivo','ficheiro'),('Arquivo','Ficheiro'),('prévias','pré-visualizações'),('Prévias','Pré-visualizações'),('prévia','pré-visualização'),('Prévia','Pré-visualização'),('salvar','guardar'),('Salvar','Guardar'),('busca','pesquisa'),('Busca','Pesquisa'),('configurações','definições'),('Configurações','Definições'),('compartilhar','partilhar'),('compartilhamento','partilha'),('concessão','concessão'),('Controles','Controlos'),('controles','controlos'),('Controle','Controlo'),('controle','controlo'),('Registros','Registos'),('registros','registos'),('Registro','Registo'),('registro','registo'),('Fazer tour','Visita guiada')]
def regional(s,pairs):
    for a,b in pairs:
        if a in ('aba','Aba','site','Site'): s=re.sub(r'\b'+re.escape(a)+r'\b',b,s)
        else: s=s.replace(a,b)
    return s
data['pt_PT']={k:regional(v,pt_pairs) for k,v in data['pt_BR'].items()}
# Use ICU's Hans-Hant conversion and Taiwan UI terminology. For portable
# rebuilds keep the generated zh_TW JSON; ICU normalization is optional.
path=local/'zh_TW.json'
# The checked-in zh_TW file is already regionalized; substitutions such as
# 源→來源 are not idempotent, so only apply them to fresh ICU output.
fresh=False
if path.exists() and set(json.loads(path.read_text()))==set(data['en']):
    tw=json.loads(path.read_text())
else:
    fresh=True
    p=subprocess.run(['swift',str(root/'tools/chinese_traditional.swift')],input=json.dumps(data['zh_CN'],ensure_ascii=False),text=True,capture_output=True,check=True)
    tw=json.loads(p.stdout)
tw_pairs=[('數據','資料'),('網頁','網頁'),('設置','設定'),('標籤頁','分頁'),('默認','預設'),('內置','內建'),('內嵌','內嵌'),('打印','列印'),('加載','載入'),('下載','下載'),('掃描','掃描'),('用戶','使用者'),('鏈接','連結'),('字符','字元'),('點擊','點選'),('選中','選取'),('核查','查核'),('渲染','算繪'),('視頻','影片'),('分類單元','分類群'),('識別','辨識'),('種加詞','種小名'),('存儲','儲存'),('源資料','來源資料'),('源標籤頁','來源分頁'),('源 PDF','來源 PDF'),('啟用','啟用'),('物種','物種'),('異名','異名'),('高亮','醒目標示')]
data['zh_TW']={k:regional(v,tw_pairs) for k,v in tw.items()} if fresh else dict(tw)
assert set(data['zh_TW'])==set(data['en'])
for lang,d in data.items():
    assert set(d)==set(data['en'])
    for k,v in d.items(): assert sorted(re.findall(r'\{\w+\}',k))==sorted(re.findall(r'\{\w+\}',v)), (lang,k)
    (local/f'{lang}.json').write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
    out=root/'_locales'/lang;out.mkdir(parents=True,exist_ok=True)
    messages={'extName':{'message':d['Fish Taxonomy Highlighter']},'extDescription':{'message':d['Find fish names in webpages and PDFs and summarize them by order, family, and genus.']}}
    assert len(messages['extDescription']['message'])<=132, (lang,len(messages['extDescription']['message']))
    (out/'messages.json').write_text(json.dumps(messages,ensure_ascii=False,indent=2)+'\n')
print(len(data['en']), 'keys in', len(data),'locales')
