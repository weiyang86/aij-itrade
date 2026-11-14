from pathlib import Path
root=Path(__file__).parent
s=(root/'src/index.html').read_text()
s=s.replace('<link rel="stylesheet" href="styles.css">','<style>\n'+(root/'src/styles.css').read_text()+'\n</style>')
for f in ['qrcode.js','model.js','app.js','workflow.js','website.js','enhancements.js','consumer.js','agency.js','sop.js','usability.js','mobile.js']:
 s=s.replace('<script src="'+f+'"></script>','<script>\n'+(root/'src'/f).read_text()+'\n</script>')
(root/'论文通-V1交互原型.html').write_text(s)
print('Built standalone HTML:',len(s.encode()),'bytes')
