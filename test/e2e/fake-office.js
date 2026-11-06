// Minimal scripted stand-in for office.js, used ONLY by test/e2e/office.test.mjs.
// It models just the API surface the task panes call, with immediate (not
// batched) semantics. Passing tests prove our call sequencing and offsets are
// self-consistent - NOT that real Word/Outlook behave identically.
(() => {
  const cfg = window.__fakeOfficeConfig;
  const log = [];
  const ok = (value) => ({ status: "succeeded", value });

  // ------------------------------------------------------------ Word
  const paras = (cfg.paragraphs ?? []).map((text, i) => ({ id: `para-${i}`, text }));
  const annotations = new Map(); // id -> { paraId, start, length, critique, deleted }
  const handlers = { popup: [], changed: [] };
  let nextAnn = 1;
  let selection = null;

  class Range {
    constructor(p, start, end) { Object.assign(this, { _p: p, start, end }); }
    get text() { return this._p.text.slice(this.start, this.end); }
    load() { return this; }
    insertText(t, loc) {
      if (loc !== "Replace") throw new Error("fake only supports Replace");
      log.push({ op: "insertText", para: this._p.id, start: this.start, old: this.text, new: t });
      this._p.text = this._p.text.slice(0, this.start) + t + this._p.text.slice(this.end);
      this.end = this.start + t.length;
      for (const h of handlers.changed) h({ uniqueLocalIds: [this._p.id], source: "Local" });
      return this; // Word returns the range of the inserted text
    }
    select() { selection = { para: this._p.id, start: this.start, end: this.end }; log.push({ op: "select", ...selection }); }
    getRange(loc) {
      if (loc === "End") return new Range(this._p, this.end, this.end);
      if (loc === "Start") return new Range(this._p, this.start, this.start);
      return new Range(this._p, this.start, this.end);
    }
    /** Word.LocationRelation of THIS range relative to `other` (documented semantics). */
    compareLocationWith(other) {
      const pos = (r, off) => paras.indexOf(r._p) * 1e6 + off;
      const [s1, e1, s2, e2] = [pos(this, this.start), pos(this, this.end), pos(other, other.start), pos(other, other.end)];
      let v;
      if (s1 === s2 && e1 === e2) v = "Equal";
      else if (s1 <= s2 && e2 <= e1) v = s1 === s2 ? "ContainsStart" : e1 === e2 ? "ContainsEnd" : "Contains";
      else if (s2 <= s1 && e1 <= e2) v = s1 === s2 ? "InsideStart" : e1 === e2 ? "InsideEnd" : "Inside";
      else if (e1 === s2) v = "AdjacentBefore";
      else if (e1 < s2) v = "Before";
      else if (s1 === e2) v = "AdjacentAfter";
      else if (s1 > e2) v = "After";
      else v = s1 < s2 ? "OverlapsBefore" : "OverlapsAfter";
      return { value: v };
    }
  }
  class Paragraph {
    constructor(p) { this._p = p; }
    get text() { return this._p.text; }
    get uniqueLocalId() { return this._p.id; }
    load() { return this; }
    search(needle, opts) {
      const items = [];
      let pos = 0;
      for (;;) {
        const i = this._p.text.indexOf(needle, pos);
        if (i < 0) break;
        items.push(new Range(this._p, i, i + needle.length));
        pos = i + needle.length;
      }
      log.push({ op: "search", needle, matchCase: opts?.matchCase });
      return { items, load() { return this; } };
    }
    insertAnnotations({ critiques }) {
      const ids = critiques.map((c) => {
        const id = `ann-${nextAnn++}`;
        annotations.set(id, { paraId: this._p.id, start: c.start, length: c.length, critique: c, deleted: false });
        return id;
      });
      return { value: ids };
    }
  }
  const byId = (id) => paras.find((p) => p.id === id);
  const document_ = {
    body: { get paragraphs() { return { items: paras.map((p) => new Paragraph(p)), load() { return this; } }; } },
    getParagraphByUniqueLocalId(id) { const p = byId(id); if (!p) throw new Error("ItemNotFound"); return new Paragraph(p); },
    getSelection() {
      const s = selection ?? { para: paras[0]?.id, start: 0, end: 0 };
      return new Range(byId(s.para), s.start, s.end);
    },
    getAnnotationById(id) {
      const a = annotations.get(id);
      return {
        delete() { if (a) a.deleted = true; },
        critiqueAnnotation: { range: a ? new Range(byId(a.paraId), a.start, a.start + a.length) : null },
      };
    },
    onParagraphChanged: { add: (h) => handlers.changed.push(h) },
    onParagraphAdded: { add: () => {} },
    onParagraphDeleted: { add: () => {} },
    onAnnotationPopupAction: { add: (h) => handlers.popup.push(h) },
  };
  window.Word = {
    run: async (cb) => cb({ document: document_, sync: async () => {} }),
    CritiqueColorScheme: { red: "Red" },
    InsertLocation: { replace: "Replace" },
    RangeLocation: { whole: "Whole", start: "Start", end: "End" },
  };

  // ------------------------------------------------------------ Outlook
  const mail = { body: cfg.bodyHtml ?? "", subject: cfg.subject ?? "", selection: { text: "", source: "body" }, sets: [] };
  const item = {
    body: { getAsync: (type, opts, cb) => { log.push({ op: "body.getAsync", type, opts }); cb(ok(mail.body)); } },
    subject: { getAsync: (cb) => cb(ok(mail.subject)) },
    getSelectedDataAsync: (type, cb) => cb(ok({ data: mail.selection.text, sourceProperty: mail.selection.source })),
    setSelectedDataAsync: (data, opts, cb) => {
      mail.sets.push({ data, opts });
      const sel = mail.selection.text;
      if (mail.selection.source === "subject") mail.subject = mail.subject.replace(sel, data);
      else mail.body = mail.body.replace(sel, data);
      mail.selection = { text: "", source: mail.selection.source };
      cb(ok(undefined));
    },
  };

  const sets = new Set(cfg.sets ?? []);
  window.Office = {
    HostType: { Word: "Word", Outlook: "Outlook" },
    CoercionType: { Html: "html", Text: "text" },
    AsyncResultStatus: { Succeeded: "succeeded", Failed: "failed" },
    MailboxEnums: { BodyMode: { HostConfig: "hostConfig", FullBody: "fullBody" } },
    context: {
      requirements: { isSetSupported: (name, v) => sets.has(`${name} ${v}`) },
      mailbox: { item },
    },
    onReady(cb) {
      return new Promise((r) => setTimeout(() => { const info = { host: cfg.host }; cb?.(info); r(info); }, 0));
    },
  };

  window.__fake = {
    log, paras, annotations, mail,
    get selection() { return selection; },
    /** place the user's caret/selection (no log entry: the user did it, not the add-in) */
    setSelection: (para, start, end = start) => { selection = { para, start, end }; },
    firePopup: (args) => Promise.all(handlers.popup.map((h) => h(args))),
    select: (text, source = "body") => { mail.selection = { text, source }; },
  };
})();
