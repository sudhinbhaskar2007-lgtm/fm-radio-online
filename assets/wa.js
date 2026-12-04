/* Floating WhatsApp chat form (Sudhin, 4 Dec 2026). FM tab: shoutout form for the RJ. News tab: simple message form. */
(function () {
  var WA = "https://wa.me/447467081180?text=";
  var btn = document.getElementById("waBtn"), panel = document.getElementById("waPanel"), form = document.getElementById("waForm");
  if (!btn || !panel || !form) return;
  function isNews() { return document.body.classList.contains("news-view"); }
  function open(v) {
    panel.hidden = !v; btn.setAttribute("aria-expanded", v ? "true" : "false");
    document.getElementById("waErr").hidden = true;
    if (v) { var f = panel.querySelector((isNews() ? ".wa-news" : ".wa-fm") + " input"); if (f) f.focus(); }
  }
  btn.addEventListener("click", function () { open(panel.hidden); });
  document.getElementById("waClose").addEventListener("click", function () { open(false); btn.focus(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) open(false); });
  function v(n) { return (form.elements[n].value || "").trim(); }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var lines;
    if (isNews()) {
      if (!v("msg")) { document.getElementById("waErr").hidden = false; return; }
      lines = ["Hi Mizhi News! 👋", v("name") && "Name: " + v("name"), "Message: " + v("msg")];
    } else {
      if (!v("wish")) { document.getElementById("waErr").hidden = false; return; }
      lines = ["Hi Mizhi FM! 🎉 Shoutout request", v("occasion") && "Occasion: " + v("occasion"), "Wish: " + v("wish"),
               v("onair") && "Name on air: " + v("onair"), v("notes") && "Notes: " + v("notes")];
    }
    window.open(WA + encodeURIComponent(lines.filter(Boolean).join("\n")), "_blank", "noopener");
    form.reset(); open(false);
  });
})();
