set -e
node master.js && node deck.js
python3 postprocess.py out/master-raw.pptx out/Spielstand_Master.pptx
python3 postprocess.py out/master-raw.pptx out/Spielstand_Master.potx potx
python3 postprocess.py out/deck-raw.pptx out/Spielstand_Vorstellung.pptx
for f in Spielstand_Master.pptx Spielstand_Master.potx Spielstand_Vorstellung.pptx; do python3 $SKILL/scripts/office/validate.py out/$f 2>&1 | tail -1; done
cd out && rm -rf r && mkdir r
python3 $SKILL/scripts/office/soffice.py --headless --convert-to pdf --outdir r Spielstand_Master.pptx Spielstand_Vorstellung.pptx >/dev/null 2>&1 || true
cd r && pdftoppm -jpeg -r 60 Spielstand_Master.pdf m && pdftoppm -jpeg -r 60 Spielstand_Vorstellung.pdf d
python3 -c "
from PIL import Image
import glob
for pre in 'md':
  fs=sorted(glob.glob(pre+'-*.jpg')); ims=[Image.open(f) for f in fs]; w,h=ims[0].size
  for k in range(0,len(ims),6):
    g=Image.new('RGB',(w*2+30,h*3+40),'#888')
    for i,im in enumerate(ims[k:k+6]): g.paste(im,((i%2)*(w+10)+10,(i//2)*(h+10)+10))
    g.save(f'{pre}grid{k//6+1}.jpg',quality=85)
"
