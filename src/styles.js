export default `
:host { --accent:#0f5c63; --accent-text:#fff; --bg:#fff; --text:#16282b; --soft:#eaf1f1; --line:#cfdcdd;
  --radius:14px; --launcher-radius:50%; --font:system-ui,-apple-system,"Segoe UI",sans-serif;
  position:fixed; z-index:2147483000; right:16px; bottom:calc(16px + env(safe-area-inset-bottom,0px));
  font:15px/1.45 var(--font); color:var(--text); color-scheme:light; }
:host([data-position="left"]) { right:auto; left:16px; }
:host([data-scheme="dark"]) { --bg:#142123; --text:#e6f0f0; --soft:#203336; --line:#34494c; color-scheme:dark; }
@media (prefers-color-scheme:dark) { :host([data-scheme="auto"]) { --bg:#142123; --text:#e6f0f0; --soft:#203336; --line:#34494c; color-scheme:dark; } }
* { box-sizing:border-box; }
[hidden] { display:none !important; }
button,input { font:inherit; }
button { cursor:pointer; }
:focus-visible { outline:3px solid var(--accent); outline-offset:2px; }
.launcher,.primary { border:0; background:var(--accent); color:var(--accent-text); }
.launcher { --p:0; display:inline-flex; align-items:center; justify-content:center; min-width:56px; height:56px; padding:0 18px;
  border-radius:var(--launcher-radius); font-size:20px; white-space:nowrap; overflow:hidden;
  box-shadow:0 6px 20px #0004; transition:transform .2s cubic-bezier(.22,1,.36,1), box-shadow .2s ease;
  animation:tsb-pop .4s cubic-bezier(.22,1,.36,1) both; }
.launcher:hover { transform:translateY(-2px) scale(1.03); box-shadow:0 10px 26px #0005; }
.launcher:active { transform:translateY(0) scale(.97); }
.tsb-label { display:inline-block; overflow:hidden; opacity:clamp(0, calc(1 - var(--p) * 1.45), 1);
  transform:translateX(calc(-6px * var(--p))); will-change:max-width, opacity, transform; }
@keyframes tsb-pop { from { opacity:0; transform:translateY(12px) scale(.92); } to { opacity:1; transform:translateY(0) scale(1); } }
@keyframes tsb-in { from { opacity:0; transform:translateY(10px) scale(.98); } to { opacity:1; transform:translateY(0) scale(1); } }
.panel { position:absolute; bottom:68px; right:0; width:min(360px,calc(100vw - 32px)); height:min(520px,calc(100dvh - 110px));
  display:flex; flex-direction:column; background:var(--bg); color:var(--text); border:1px solid var(--line);
  border-radius:var(--radius); overflow:hidden; box-shadow:0 16px 48px #0003;
  animation:tsb-in .2s cubic-bezier(.22,1,.36,1); }
:host([data-position="left"]) .panel { right:auto; left:0; }
header { display:flex; justify-content:space-between; align-items:center; gap:8px; padding:10px 12px 10px 16px; border-bottom:3px solid var(--accent); }
header strong { display:block; font-size:16px; }
.status { font-size:12px; opacity:.75; }
.close { display:inline-flex; align-items:center; justify-content:center; border:0; border-radius:8px; background:none; color:inherit; font-size:24px; width:44px; height:44px; transition:background .15s ease; }
.close:hover { background:var(--soft); }
.terms { padding:20px; overflow:auto; flex:1; }
.terms a { color:inherit; }
.primary { padding:12px 18px; border-radius:var(--radius); width:100%; transition:filter .15s ease, transform .15s ease; }
.primary:hover { filter:brightness(1.06); }
.primary:active { transform:scale(.98); }
.log { flex:1; overflow-y:auto; overscroll-behavior:contain; padding:14px; display:flex; flex-direction:column; gap:10px; }
.msg { max-width:85%; padding:9px 13px; border-radius:var(--radius); overflow-wrap:anywhere; }
.bot { align-self:flex-start; background:var(--soft); border-bottom-left-radius:3px; }
.user { align-self:flex-end; background:var(--accent); color:var(--accent-text); border-bottom-right-radius:3px; }
:host([data-style="minimal"]) .msg { background:none; color:inherit; padding:2px 0; }
:host([data-style="minimal"]) .user { font-weight:600; text-align:right; }
.sign { display:block; margin-top:8px; padding:10px 26px 10px 12px; min-height:44px; background:var(--accent); color:var(--accent-text);
  text-decoration:none; clip-path:polygon(0 0,calc(100% - 16px) 0,100% 50%,calc(100% - 16px) 100%,0 100%); }
.sign:focus-visible { outline-offset:-4px; outline-color:var(--accent-text); }
form { display:flex; gap:8px; padding:10px; border-top:1px solid var(--line); }
input { flex:1; min-width:0; font-size:16px; padding:10px 12px; border:1px solid var(--line); border-radius:var(--radius); background:var(--bg); color:var(--text); }
form .primary { width:auto; }
@media (prefers-reduced-motion:reduce) { .launcher, .panel { animation:none; } .launcher, .primary, .close { transition:none; } }
@media (max-width:480px) {
  :host { right:14px; bottom:calc(14px + env(safe-area-inset-bottom,0px)); }
  :host([data-position="left"]) { right:auto; left:14px; }
  .panel { position:fixed; inset:0; width:100%; height:100dvh; border-radius:0; border:0; box-shadow:none; }
  :host([data-position="left"]) .panel { left:0; }
  header { padding-top:calc(10px + env(safe-area-inset-top,0px)); }
  form { padding-bottom:calc(10px + env(safe-area-inset-bottom,0px)); }
  .launcher[aria-expanded="true"] { display:none; }
}
`;
