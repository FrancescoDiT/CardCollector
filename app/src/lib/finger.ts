// Whether the last press was made with a finger. A window that opens then does not open the keyboard of the phone, which would cover half of it.
let touch = false;
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", ({ pointerType }) => { touch = pointerType === "touch"; }, true);
  document.addEventListener("keydown", () => { touch = false; }, true);
}
export const pressedWithFinger = () => touch;
