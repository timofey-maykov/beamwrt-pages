// Use native popovers when present. One shared outside-click handler for older Safari.
let active;
export function menuCompat(button, panel) {
  if (typeof panel.showPopover === "function") return;
  const setOpen = open => {
    if (open) {
      active?.hidePopover();
      const before = new Event("beforetoggle");
      before.newState = "open";
      panel.dispatchEvent(before);
    }
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    active = open ? panel : active === panel ? null : active;
    panel.dispatchEvent(new Event("toggle"));
  };
  panel.hidden = true;
  button.setAttribute("aria-expanded","false");
  panel.hidePopover = () => setOpen(false);
  button.onclick = () => setOpen(panel.hidden);
  panel.querySelector('[popovertargetaction="hide"]')?.addEventListener("click",()=>{
    panel.hidePopover(); button.focus();
  });
  panel.returnFocus = () => button.focus();
}
if (!HTMLElement.prototype.showPopover) {
  document.addEventListener("click", e=>{
    if(active && !active.contains(e.target) && !e.target.closest("#menu,.paired-more")) active.hidePopover();
  }, true);
  document.addEventListener("keydown", e=>{
    if(active && e.key==="Escape"){active.returnFocus(); active.hidePopover();}
  });
}
