/* Atelier de Dossiers — Rendu de l'aperçu paginé (HTML imprimable). */

/* ---------- Rendu : PREVIEW ---------- */
// Échappe aussi les guillemets : le résultat peut être placé dans un attribut.
function escapeHtml(s) {
    return String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
function nl2p(text) {
    return escapeHtml(text).replace(/\n/g, "<br>");
}

// Texte enrichi : échappement HTML, puis mini-markdown en ligne.
//   **gras**   *italique*   \* pour un astérisque littéral
// Comme en Markdown, un retour à la ligne simple est une espace (les textes collés depuis
// un PDF en contiennent au milieu des phrases) ; une ligne vide force un saut de ligne.
const ESC_STAR = "\u0001";
function rich(text) {
    let h = String(text ?? "")
        .replace(/\r\n?/g, "\n")
        .replace(/\\\*/g, ESC_STAR);
    h = escapeHtml(h)
        .replace(/[ \t]*\n(?:[ \t]*\n)+[ \t]*/g, "<br>")
        .replace(/[ \t]*\n[ \t]*/g, " ");
    h = h.replace(/\*\*(\S(?:.*?\S)?)\*\*/g, "<strong>$1</strong>");
    h = h.replace(/\*(\S(?:[^*]*?\S)?)\*/g, "<em>$1</em>");
    return linkSectionCodes(h).replaceAll(ESC_STAR, "*");
}

// Transforme les codes de section du dossier courant (ex. « GDN-03 ») en liens vers la
// section, cliquables dans l'aperçu comme dans le PDF. Les codes d'autres dossiers
// (autre préfixe) et les numéros sans section correspondante restent du texte simple.
// N'opère que sur du texte déjà échappé : aucune balise de rich() ne porte d'attribut.
// "doc" : les codes renvoient aux sections du dossier affiché (aperçu, PDF) ;
// "archive" : tout code connu de l'archive (ARC-03, GRD-05…) renvoie à la page de
// l'entrée correspondante (vues de l'archive, édition d'une entrée).
let richLinkMode = "doc";
let codeIndexCache = null;
let numberIndexCache = null;

function linkSectionCodes(html) {
    if (richLinkMode === "archive") {
        if (!codeIndexCache) codeIndexCache = codeIndex();
        if (!numberIndexCache) numberIndexCache = dossierNumberIndex();
        // N° de dossier complet (CEL-VC-001) → le dossier
        html = html.replace(
            /(^|[^A-Za-z0-9-])([A-Z]{2,6}-[A-Z0-9]{1,6}-\d{2,4})(?![A-Za-z0-9-])/g,
            (m, before, num) => {
                const id = numberIndexCache.get(num);
                return id ? `${before}<a class="xref" href="#/dossier/${id}">${num}</a>` : m;
            },
        );
        return html.replace(
            /(^|[^A-Za-z0-9-])([A-Z]{2,6}-\d{2})(?![A-Za-z0-9-])/g,
            (m, before, code) => {
                const hit = codeIndexCache.get(code);
                if (!hit || !archive.entries.has(hit.entry)) return m;
                const title = escapeHtml(archive.entries.get(hit.entry).title);
                return `${before}<a class="xref" href="#/entree/${hit.entry}" title="${title}">${code}</a>`;
            },
        );
    }
    const prefix = docPrefix().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(^|[^A-Za-z0-9-])(${prefix}-(\\d{2}))(?![A-Za-z0-9-])`, "g");
    return html.replace(re, (m, before, code, num) => {
        const n = parseInt(num, 10);
        const target =
            n === 0 ? "note-usage" : doc.sections[n - 1] && doc.sections[n - 1].id;
        if (!target) return m;
        return `${before}<a class="xref" href="#${target}">${code}</a>`;
    });
}

function renderBlockHtml(b) {
    switch (b.type) {
        case "heading2":
            return `<div class="sec-h2">${escapeHtml(b.text)}</div>`;
        case "paragraph":
            return `<p class="p-body${b.italic ? " italic" : ""}">${rich(b.text)}</p>`;
        case "bullets":
            return `<ul class="bullets">${b.items.map((i) => `<li>${rich(i)}</li>`).join("")}</ul>`;
        case "callout": {
            const meta = tagStyle(b.tag);
            return `<div class="callout" style="border-left-color:${meta.border};background:${meta.calloutBg};">
        <span class="ctag" style="background:${meta.bg};">${meta.label}</span><span class="ctitle">${rich(b.title)}</span>
        ${b.paragraphs.map((p) => `<p>${rich(p)}</p>`).join("")}
      </div>`;
        }
        case "table": {
            if (b.layout === "badge-label-value") {
                return `<table class="stat">${b.rows.map((r) => `<tr><td class="badge" style="width:44px;">${escapeHtml(r.a)}</td><td class="label">${escapeHtml(r.c)}</td><td>${rich(r.b)}</td></tr>`).join("")}</table>`;
            }
            if (b.layout === "badge-value") {
                return `<table class="stat">${b.rows.map((r) => `<tr><td class="badge">${escapeHtml(r.a)}</td><td>${rich(r.b)}</td></tr>`).join("")}</table>`;
            }
            return `<table class="stat">${b.rows.map((r) => `<tr><td class="label">${escapeHtml(r.a)}</td><td>${rich(r.b)}</td></tr>`).join("")}</table>`;
        }
        case "card": {
            // Couleur d'accent facultative (ex. degrés de gravité) ; elle prime sur `tone`.
            const acc = isValidHex(b.accent || "") ? normalizeHex(b.accent) : null;
            const cardStyle = acc
                ? ` style="border-left-color:${acc};background:${derivePalette(acc).accentBg};"`
                : "";
            const headStyle = acc ? ` style="color:${acc};"` : "";
            return `<div class="card${b.tone === "accent" ? " card-accent" : ""}"${cardStyle}>
        <div class="card-header">
        <div class="chead"${headStyle}>${escapeHtml(b.badgeText)}</div>
        <div class="dot-separator"${headStyle}>·</div>
        <div class="ctitle2">${escapeHtml(b.title)}</div>
        </div>
        <p>${rich(b.pitch)}</p>
        <table>${b.rows.map((r) => `<tr><td>${escapeHtml(r.a)}</td><td>${rich(r.b)}</td></tr>`).join("")}</table>
      </div>`;
        }
        case "crossref":
            return `<div class="crossref"><b>→ RENVOI</b> &nbsp;${rich(b.text)}</div>`;
        default: // pagebreak : géré par renderPreview (découpage des pages)
            return "";
    }
}

function updateTocPages() {
    const preview = document.getElementById("preview");

    const pages = [...preview.querySelectorAll(".page")];

    doc.sections.forEach((section) => {
        const target = document.getElementById(section.id);
        if (!target) return;

        const pageElement = target.closest(".page");
        if (!pageElement) return;

        const pageNumber = pages.indexOf(pageElement) + 1;

        const tocEntry = preview.querySelector(
            `.toc-page[data-toc="${section.id}"]`
        );

        if (tocEntry) {
            tocEntry.textContent = pageNumber;
        }
    });
}

/* ---------- Mention de licence (affichée sur le site, jamais imprimée) ---------- */
const LICENSE_FOOTER_HTML = `<footer class="license-footer no-print">
    Lore © TheAveron, sous licence
    <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.fr" rel="license" target="_blank">CC BY-NC-SA 4.0</a>
    : vous pouvez le partager et l'adapter, sans usage commercial, en citant l'auteur et sous la même licence.
    Code sous <a href="https://github.com/TheAveron/Notes-editor/blob/main/LICENSE" target="_blank">GPL v3</a>.
    <a href="https://github.com/TheAveron/Notes-editor/blob/main/LICENSE-CONTENU.md" target="_blank">Détails</a>
</footer>`;

/* ---------- Pages trop longues ---------- */
// Hauteur d'une feuille A4 en pixels CSS, et tolérance avant de signaler un débordement.
const A4_HEIGHT_PX = (297 * 96) / 25.4;
const OVERFLOW_TOLERANCE_PX = 2;
let overflowingSections = new Set();

// Une page est une feuille A4 : si son contenu dépasse, l'impression le coupe sur deux
// feuilles et décale la numérotation. On mesure la hauteur naturelle de chaque page
// (sans sa hauteur minimale) et on signale celles qui dépassent.
function checkOverflow() {
    const preview = document.getElementById("preview");
    // Pendant la mesure l'aperçu raccourcit : on rétablit ensuite sa position de défilement,
    // sinon elle serait ramenée en arrière à chaque frappe en fin de document.
    const scrollTop = preview.scrollTop;
    preview.classList.add("measuring");
    const pages = [...preview.querySelectorAll(".page")];
    const heights = pages.map((p) => p.offsetHeight);
    preview.classList.remove("measuring");
    preview.scrollTop = scrollTop;

    overflowingSections = new Set();
    let count = 0;
    pages.forEach((p, i) => {
        const excess = heights[i] - A4_HEIGHT_PX;
        if (excess <= OVERFLOW_TOLERANCE_PX) return;
        count++;
        if (p.dataset.section) overflowingSections.add(p.dataset.section);
        p.classList.add("overflowing");
        const mm = Math.ceil((excess * 25.4) / 96);
        p.insertAdjacentHTML(
            "afterbegin",
            `<div class="overflow-flag no-print">⚠ Page trop longue d'environ ${mm} mm : à l'impression, elle sera coupée sur deux feuilles. Ajoutez un saut de page ou raccourcissez le contenu.</div>`,
        );
    });

    const status = document.getElementById("layout-status");
    if (status)
        status.textContent = count
            ? `⚠ ${count} page${count > 1 ? "s" : ""} trop longue${count > 1 ? "s" : ""}`
            : "";
    markSidebarOverflow();
}

// Reporte l'avertissement sur les sections concernées dans le panneau de gauche.
function markSidebarOverflow() {
    document.querySelectorAll("#sidebar .section-card").forEach((card) => {
        card.classList.toggle(
            "has-overflow",
            overflowingSections.has(card.dataset.sid),
        );
    });
}

// Aperçu d'une entrée seule : une page de lecture à la largeur A4 et de hauteur libre
// (la pagination n'existe que dans les dossiers), sans couverture ni sommaire.
function renderEntryPreview(styleVars) {
    const sec = doc.sections[0];
    const kinds = Object.fromEntries(ArchiveModel.KINDS);
    const header = `<div class="doc-header"><span>ENTRÉE · ${escapeHtml((kinds[sec._kind] || "").toUpperCase())}</span><span>${escapeHtml(sec._entry || "")}</span></div>`;
    const pages = [];
    let cur = `<div class="sec-h1" id="${sec.id}">${escapeHtml(sec.title)}</div>`;
    sec.blocks.forEach((block) => {
        cur += renderBlockHtml(block).replace(
            /^\s*<([a-z0-9]+)/i,
            `<$1 data-bid="${block.id}"`,
        );
    });
    pages.push(cur);
    document.getElementById("preview").innerHTML = pages
        .map(
            (inner) =>
                `<div class="page reading-page" style="${styleVars}" data-section="${sec.id}">${header}${inner}</div>`,
        )
        .join("") + LICENSE_FOOTER_HTML;
    overflowingSections = new Set();
    const status = document.getElementById("layout-status");
    if (status) status.textContent = "";
    applyLinkedHighlight();
}

function renderPreview() {
    codeIndexCache = null;
    numberIndexCache = null;
    richLinkMode = editorMode === "entry" ? "archive" : "doc";
    const pal = derivePalette(doc.color);
    const stampColor = doc.stampStyle === "red" ? FIXED.red : pal.accent;
    const stampBg = doc.stampStyle === "red" ? FIXED.redBg : pal.accentBg;
    const styleVars = `--doc-accent:${pal.accent};--doc-ink:${pal.ink};--doc-inkmid:${pal.inkMid};--doc-card:${pal.card};--stamp-color:${stampColor};--stamp-bg:${stampBg};`;

    if (editorMode === "entry") return renderEntryPreview(styleVars);

    const header = () =>
        `<div class="doc-header"><span>DOSSIER ${escapeHtml(docNumber())}</span><span>${escapeHtml(doc.footerBrand)}</span></div>`;
    const footer = (n, total) =>
        `<div class="page-footer">— ${n} / ${total} —</div>`;

    // On construit d'abord le contenu INTERNE de chaque page logique (une par section + pages fixes),
    // puis on numérote en une seule passe une fois le total connu.
    const pagesInner = [];

    // Page de couverture
    let cover = `<div class="cover-org">${escapeHtml(doc.cover.orgLine)}</div><hr class="cover-rule">`;
    cover += `<div class="cover-kicker">${escapeHtml(doc.cover.kicker)}</div>`;
    cover += `<div class="cover-title">${escapeHtml(doc.cover.title)}</div>`;
    cover += `<div class="cover-subtitle">${escapeHtml(doc.cover.subtitle)}</div>`;
    cover += `<div class="cover-stamp-box"><div class="cover-stamp"><p style="margin: 0; text-align: center">${nl2p(doc.cover.stampText)}</p></div></div>`;
    cover += `<table class="meta-table">${doc.cover.meta.map((m) => `<tr><td>${escapeHtml(m.a)}</td><td>${linkSectionCodes(escapeHtml(m.b))}</td></tr>`).join("")}</table>`;
    pagesInner.push(cover);

    // Note d'usage
    let note = `<div class="sec-h1" id="note-usage"><span class="code">${escapeHtml(docPrefix())}-00</span><span class="dot-separator">·</span>NOTE D'USAGE</div>`;
    note += `<p class="p-body">${rich(doc.noteUsage.text)}</p>`;
    if (doc.noteUsage.includeTagLegend) {
        const legends = [
            [
                "confirme",
                "Fait établi avec certitude. Le contredire fragiliserait la cohérence de l'ensemble de la collection.",
            ],
            [
                "hypothese",
                "Reconstitution ou supposition cohérente avec les faits établis, mais non tranchée : elle peut être retenue telle quelle, adaptée ou remplacée.",
            ],
            [
                "hook",
                "Situation ou tension qui pourrait servir de point de départ à qui voudrait agir.",
            ],
            [
                "attention",
                "Point de vigilance : risque de confusion, d'incohérence, ou information à ne pas révéler trop tôt.",
            ],
        ];
        legends.forEach(([tag, txt]) => {
            const meta = tagStyle(tag);
            note += `<div class="callout" style="border-left-color:${meta.border};background:${meta.calloutBg};">
        <span class="ctag" style="background:${meta.bg};">${meta.label}</span>
        <p>${escapeHtml(txt)}</p></div>`;
        });
    }
    pagesInner.push(note);

    // Table des matières (statique)
    let toc = `<div class="sec-h1">TABLE DES MATIÈRES</div>`;
    toc +=
        `<ul class="toc-list">` +
        doc.sections
            .map(
                (s, i) =>
                    `<li><a href="#${s.id}"><span class="code">${escapeHtml(sectionCode(i))}</span><span class="dot-separator">·</span>${escapeHtml(s.title)}<span class="toc-page" data-toc="${s.id}"></span></a></li>`,
            )
            .join("") +
        `</ul>`;
    pagesInner.push(toc);

    // Sections de contenu : un saut de page termine la page courante et en ouvre une nouvelle.
    // Chaque page de contenu retient la section à laquelle elle appartient (data-section),
    // pour signaler dans le panneau les sections dont une page déborde.
    const pageSection = pagesInner.map(() => null);
    // Couverture et note d'usage : réglées dans le panneau « Couverture du document »
    const pagePanel = ["cover", "cover", null];
    doc.sections.forEach((s, i) => {
        const title = (cont) =>
            `<div class="sec-h1"${cont ? "" : ` id="${s.id}"`}><span class="code">${escapeHtml(sectionCode(i))}</span><span class="dot-separator">·</span>${escapeHtml(s.title)}${cont ? ` <span class="sec-cont">(suite)</span>` : ""}</div>`;
        let currentPage = title(false);

        s.blocks.forEach((block) => {
            if (block.type === "pagebreak") {
                pagesInner.push(currentPage);
                pageSection.push(s.id);
                currentPage = block.repeatTitle ? title(true) : "";
            } else {
                // data-bid relie l'élément rendu à son éditeur dans le panneau
                currentPage += renderBlockHtml(block).replace(
                    /^\s*<([a-z0-9]+)/i,
                    `<$1 data-bid="${block.id}"`,
                );
            }
        });

        // Dernière page de la section
        if (currentPage.trim() !== "") {
            pagesInner.push(currentPage);
            pageSection.push(s.id);
        }
    });

    const total = pagesInner.length;
    const html = pagesInner
        .map(
            (inner, i) =>
                `<div class="page" style="${styleVars}"${pageSection[i] ? ` data-section="${pageSection[i]}"` : ""}${pagePanel[i] ? ` data-panel="${pagePanel[i]}"` : ""}>${header()}${inner}${footer(i + 1, total)}</div>`,
        )
        .join("");

    document.getElementById("preview").innerHTML = html + LICENSE_FOOTER_HTML;
    updateTocPages();
    checkOverflow();
    applyLinkedHighlight();
}
