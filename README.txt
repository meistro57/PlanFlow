STEEL READER

Copy this folder to any web server (Apache, nginx, IIS, or Laravel's public folder)
and open it in a browser, for example http://your-server/steel-reader/

Quick test on your own machine, from inside this folder:
    python3 -m http.server 8080
then open http://localhost:8080

TWO PAGES
    index.html     reads architect and engineer sets: steel list, bookmarks, links, clouds
    combine.html   combines shop drawings into one PDF and adds up their parts tables

Do not open index.html by double-clicking it. It needs to come from a web server.

Nothing is uploaded. Each PDF is read and marked up inside the user's own browser.
There is no login, so anyone who can reach the address can use the page.
Needs PDFs printed from CAD. Scans will not work.

Files: index.html (the page), steel.js (reads drawings), member.js (member and datum model), cloud.js (writes the PDF), export.js (safe CSV and clipboard output), combine.html and shop.js (shop drawings),
pdf.min.js and pdf.worker.min.js (PDF.js 3.11.174, Apache 2.0), pdf-lib.min.js (pdf-lib 1.17.1, MIT)
