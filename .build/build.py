import re, shutil, pathlib, json
SRC = pathlib.Path("/tmp/claude-0/s/912956705507/scratchpad/essai-bilan/essai-bilan.html")
OUT = pathlib.Path("dist"); OUT.mkdir(exist_ok=True); (OUT/"fonts").mkdir(exist_ok=True)
s = SRC.read_text()
split = s.index('<div class="wrap" id="app">')
head, body = s[:split], s[split:]
# head: drop artifact-only bits, google fonts -> local
head = re.sub(r'<title>.*?</title>', '', head)
head = head.replace('<meta name="claude:viewport-fit-sides" content="cover">', '')
head = re.sub(r'<link rel="preconnect"[^>]*>\s*', '', head)
head = re.sub(r'<link href="https://fonts.googleapis.com[^>]*>\s*', '', head)
FONTS = """@font-face{font-family:Geist;src:url(fonts/Geist-Variable.woff2) format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"Geist Mono";src:url(fonts/GeistMono-Variable.woff2) format("woff2");font-weight:100 900;font-display:swap}
"""
head = head.replace("<style>", "<style>\n" + FONTS + pathlib.Path("src/lock.css").read_text(), 1)
# body: remove essai note
body = re.sub(r'\s*<p class="note">Essai uniquement.*?</p>', '', body, count=1, flags=re.S)
# main script -> deferred start after unlock
a = '<script>\n{\ndocument.body.classList.add("noai");'
assert body.count(a) == 1
body = body.replace(a, '<script>\nwindow.__startApp = () => {\ndocument.body.classList.add("noai");')
i = body.rindex('}\n</script>'); body = body[:i] + '};\n</script>' + body[i+len('}\n</script>'):]
body = body.replace("Object.keys(localStorage)", "LS.keys()").replace("localStorage", "LS")
# exported documents: local fonts instead of Google
body = body.replace('<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">',
  '<style>@font-face{font-family:Geist;src:url(${new URL("fonts/Geist-Variable.woff2", location.href)}) format("woff2");font-weight:100 900}@font-face{font-family:"Geist Mono";src:url(${new URL("fonts/GeistMono-Variable.woff2", location.href)}) format("woff2");font-weight:100 900}</style>')
assert "fonts.googleapis" not in body, "google fonts left"
body = body.replace("Exporter toutes les données (.json)", "Export lisible, non chiffré (.json)")
body = body.replace("Effacer les données d’essai", "Effacer toutes les données")
html = f"""<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Physio+</title>
<meta name="theme-color" content="#050606">
<meta name="color-scheme" content="dark light">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon-192.png" type="image/png">
<link rel="apple-touch-icon" href="icon-192.png">
{head.strip()}
<script>{pathlib.Path("src/vault.js").read_text()}</script>
</head>
<body class="locked">
{pathlib.Path("src/lock.html").read_text()}
{body.strip()}
</body>
</html>
"""
(OUT/"index.html").write_text(html)
for f in ["Geist-Variable.woff2"]: shutil.copy("node_modules/geist/dist/fonts/geist-sans/"+f, OUT/"fonts"/f)
shutil.copy("node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2", OUT/"fonts/GeistMono-Variable.woff2")
VERSION = __import__("hashlib").sha1(html.encode()).hexdigest()[:8]
(OUT/"sw.js").write_text(pathlib.Path("src/sw.js").read_text().replace("__VERSION__", VERSION))
(OUT/"manifest.webmanifest").write_text(json.dumps({
  "name": "Physio+", "short_name": "Physio+", "lang": "fr", "start_url": "./", "scope": "./", "display": "standalone",
  "background_color": "#050606", "theme_color": "#050606", "description": "Dossiers, tests, séances et courriers du kiné.",
  "icons": [{"src": "icon-192.png", "sizes": "192x192", "type": "image/png"}, {"src": "icon-512.png", "sizes": "512x512", "type": "image/png"},
            {"src": "icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}]}, ensure_ascii=False, indent=2))
(OUT/".nojekyll").write_text("")
print("built", VERSION, len(html))
