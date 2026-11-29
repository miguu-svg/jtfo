"""Feinschliff nach pptxgenjs: Textstile des Masters, Namen und Aufzählungen der Platzhalter,
Alternativtexte der Logos, optional Umwandlung in eine Vorlage (.potx)."""
import re, sys, zipfile, shutil, os

NAMES = {
    'DACHZEILE': 'Dachzeile', 'Titel der Präsentation': 'Titel', 'Folientitel': 'Titel', 'Kapitelüberschrift': 'Titel',
    'Agenda': 'Titel', 'Danke': 'Titel', 'Untertitel, Anlass oder Datum': 'Untertitel', 'Worum es in diesem Teil geht': 'Untertitel',
    'Anlass, Datum': 'Untertitel', '01': 'Kapitelnummer', 'Text eingeben': 'Inhalt', 'Linke Spalte': 'Inhalt links',
    'Rechte Spalte': 'Inhalt rechts', 'Vorher': 'Überschrift links', 'Nachher': 'Überschrift rechts',
    'Punkte der linken Seite': 'Inhalt links', 'Punkte der rechten Seite': 'Inhalt rechts', 'Bild einfügen': 'Bild',
    '24:19': 'Kennwert', 'Was die Zahl bedeutet': 'Kennwert-Beschriftung', 'Ein Satz Einordnung': 'Einordnung',
    'Ein kurzer, starker Satz als Zitat': 'Zitat', 'Name, Rolle': 'Quelle', 'Punkt eins': 'Agendapunkte',
    'Name · E-Mail · Webseite': 'Kontakt',
}
BULLETS = {'Inhalt', 'Inhalt links', 'Inhalt rechts'}
NUMBERED = {'Agendapunkte'}

TQT, SCHIEFER, NACHT = '00756A', '46536B', '0B1320'

def lvl(n, mar, ind, bu, sz, color=None, num=False):
    b = (f'<a:buClr><a:srgbClr val="{color}"/></a:buClr><a:buFont typeface="Arial"/><a:buAutoNum type="arabicPeriod"/>' if num
         else f'<a:buClr><a:srgbClr val="{color}"/></a:buClr><a:buFont typeface="Arial"/><a:buChar char="{bu}"/>')
    return (f'<a:lvl{n}pPr marL="{mar}" indent="{ind}"><a:spcBef><a:spcPts val="0"/></a:spcBef><a:spcAft><a:spcPts val="600"/></a:spcAft>'
            f'{b}<a:defRPr sz="{sz}"/></a:lvl{n}pPr>')

def bullet_lst(num=False):
    out = lvl(1, 285750, -285750, '■', 1800, TQT, num)
    out += lvl(2, 571500, -228600, '–', 1600, SCHIEFER)
    for n in range(3, 10):
        out += lvl(n, 857250 + (n - 3) * 228600, -228600, '·', 1400, SCHIEFER)
    return out

TXSTYLES = ('<p:txStyles><p:titleStyle><a:lvl1pPr algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1">'
            '<a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:spcBef><a:spcPct val="0"/></a:spcBef><a:buNone/>'
            '<a:defRPr sz="3800" b="1" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/><a:ea typeface="+mj-ea"/><a:cs typeface="+mj-cs"/></a:defRPr></a:lvl1pPr></p:titleStyle>'
            '<p:bodyStyle>' + ''.join(
                f'<a:lvl{n}pPr marL="{m}" indent="{i}" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1">'
                f'<a:lnSpc><a:spcPct val="105000"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef><a:spcAft><a:spcPts val="600"/></a:spcAft>'
                f'<a:buClr><a:srgbClr val="{c}"/></a:buClr><a:buFont typeface="Arial"/><a:buChar char="{ch}"/>'
                f'<a:defRPr sz="{sz}" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl{n}pPr>'
                for n, m, i, c, ch, sz in [(1, 285750, -285750, TQT, '■', 1800), (2, 571500, -228600, SCHIEFER, '–', 1600)] + [(k, 857250 + (k - 3) * 228600, -228600, SCHIEFER, '·', 1400) for k in range(3, 10)])
            + '</p:bodyStyle><p:otherStyle><a:defPPr><a:defRPr lang="de-DE"/></a:defPPr>' + ''.join(
                f'<a:lvl{n}pPr marL="{(n-1)*457200}" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:defRPr sz="1800" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl{n}pPr>'
                for n in range(1, 10)) + '</p:otherStyle></p:txStyles>')

SP = re.compile(r'<p:sp>.*?</p:sp>', re.S)

def fix_layout(xml):
    def one(m):
        sp = m.group(0)
        if '<p:ph' not in sp:
            return sp
        t = re.search(r'<a:t>([^<]*)</a:t>', sp)
        name = NAMES.get(t.group(1) if t else '', None)
        if not name:
            return sp
        sp = re.sub(r'(<p:cNvPr id="\d+" name=")[^"]*(")', lambda mm: mm.group(1) + name + mm.group(2), sp, count=1)
        if name in BULLETS or name in NUMBERED:
            num = name in NUMBERED
            # Aufzählung statt buNone: Ebene 1 behält Größe und Farbe aus dem Layout
            sp = re.sub(r'<a:lvl1pPr indent="0" marL="0">(?:<a:spcAft>.*?</a:spcAft>)?<a:buNone/>(<a:defRPr[^>]*>.*?</a:defRPr>)</a:lvl1pPr>',
                        lambda mm: bullet_lst(num).replace('<a:defRPr sz="1800"/>', mm.group(1), 1), sp, count=1, flags=re.S)
            sp = re.sub(r'<a:pPr indent="0" marL="0">(?:<a:spcAft>.*?</a:spcAft>)?<a:buNone/></a:pPr>', '<a:pPr/>', sp)
        return sp
    xml = SP.sub(one, xml)
    xml = re.sub(r'descr="[^"]*logo-mark-dark\.png"', 'descr="Spielstand Bildmarke"', xml)
    xml = re.sub(r'descr="[^"]*logo-mark\.png"', 'descr="Spielstand Bildmarke"', xml)
    xml = re.sub(r'descr="[^"]*logo-horizontal(-dark)?\.png"', 'descr="Spielstand – Der Turnierplaner"', xml)
    xml = re.sub(r'descr="/[^"]*"', 'descr=""', xml)
    return xml

BU = re.compile(r'<a:pPr(?P<lvl> lvl="\d")? marL="\d+" indent="-\d+">(?:<a:spcAft>.*?</a:spcAft>)?<a:buSzPct val="100000"/><a:buChar char="&#x2022;"/></a:pPr>')

def slide_sp(m):
    """In Platzhaltern: Aufzählung aus dem Layout erben (Zeichen, Farbe, Nummerierung) statt pptxgenjs-Punkt."""
    sp = m.group(0)
    if '<p:ph' not in sp:
        return sp
    return BU.sub(lambda mm: '<a:pPr%s/>' % (mm.group('lvl') or ''), sp)

def dedupe_media(tmp):
    """pptxgenjs legt jedes Logo je Layout neu ab. Gleiche Bilder auf eine Datei zusammenlegen
    (mehrere Beziehungen dürfen auf denselben Medienteil zeigen); hält die Datei klein."""
    import hashlib
    md = os.path.join(tmp, 'ppt/media')
    if not os.path.isdir(md):
        return
    first, alias = {}, {}
    for f in sorted(os.listdir(md)):
        h = hashlib.sha256(open(os.path.join(md, f), 'rb').read()).hexdigest()
        if h in first and os.path.splitext(f)[1] == os.path.splitext(first[h])[1]:
            alias[f] = first[h]
        else:
            first.setdefault(h, f)
    if not alias:
        return
    for root, _, files in os.walk(tmp):
        for f in files:
            if not f.endswith('.rels'):
                continue
            p = os.path.join(root, f)
            x = open(p, encoding='utf-8').read()
            y = re.sub(r'Target="([^"]*/media/)([^"/]+)"', lambda m: f'Target="{m.group(1)}{alias.get(m.group(2), m.group(2))}"', x)
            if y != x:
                open(p, 'w', encoding='utf-8').write(y)
    for f in alias:
        os.remove(os.path.join(md, f))

def run(src, dst, potx=False, title='Spielstand'):
    tmp = dst + '.d'
    shutil.rmtree(tmp, ignore_errors=True)
    with zipfile.ZipFile(src) as z:
        z.extractall(tmp)
    m = os.path.join(tmp, 'ppt/slideMasters/slideMaster1.xml')
    s = open(m, encoding='utf-8').read()
    s = re.sub(r'<p:txStyles>.*</p:txStyles>', TXSTYLES, s, flags=re.S)
    open(m, 'w', encoding='utf-8').write(s)
    ld = os.path.join(tmp, 'ppt/slideLayouts')
    for f in os.listdir(ld):
        if f.endswith('.xml'):
            p = os.path.join(ld, f)
            x = fix_layout(open(p, encoding='utf-8').read())
            open(p, 'w', encoding='utf-8').write(x)
    sd = os.path.join(tmp, 'ppt/slides')
    if os.path.isdir(sd):
        for f in os.listdir(sd):
            if f.endswith('.xml'):
                p = os.path.join(sd, f)
                x = open(p, encoding='utf-8').read()
                x = re.sub(r'descr="/[^"]*"', 'descr=""', x)
                x = SP.sub(slide_sp, x)
                open(p, 'w', encoding='utf-8').write(x)
    dedupe_media(tmp)
    if potx:
        ct = os.path.join(tmp, '[Content_Types].xml')
        c = open(ct, encoding='utf-8').read()
        c = c.replace('application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml',
                      'application/vnd.openxmlformats-officedocument.presentationml.template.main+xml')
        open(ct, 'w', encoding='utf-8').write(c)
    if os.path.exists(dst):
        os.remove(dst)
    with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:
        # [Content_Types].xml zuerst
        z.write(os.path.join(tmp, '[Content_Types].xml'), '[Content_Types].xml')
        for root, _, files in os.walk(tmp):
            for f in files:
                full = os.path.join(root, f)
                rel = os.path.relpath(full, tmp)
                if rel == '[Content_Types].xml':
                    continue
                z.write(full, rel)
    shutil.rmtree(tmp)

if __name__ == '__main__':
    run(sys.argv[1], sys.argv[2], potx=len(sys.argv) > 3 and sys.argv[3] == 'potx')
