export interface PickerOption {
  value: string;
  label: string;
}

export function optionsFromSelect(select: HTMLSelectElement): PickerOption[] {
  return [...select.options].map((option) => ({
    value: option.value,
    label: option.textContent?.trim() || option.value,
  }));
}

export function setSelectValue(select: HTMLSelectElement, value: string): void {
  if (select.value === value) return;
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

export function renderChoiceButtons(
  host: HTMLElement,
  options: readonly PickerOption[],
  selected: string,
  onPick: (value: string) => void,
): void {
  host.replaceChildren();
  for (const option of options) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.value = option.value;
    button.textContent = option.label;
    button.classList.toggle("active", option.value === selected);
    button.addEventListener("click", () => onPick(option.value));
    host.append(button);
  }
}

export function bindSelectChoices(
  select: HTMLSelectElement,
  host: HTMLElement,
  onPick?: (value: string) => void,
): void {
  const paint = () => {
    renderChoiceButtons(host, optionsFromSelect(select), select.value, (value) => {
      setSelectValue(select, value);
      onPick?.(value);
      paint();
    });
  };
  select.addEventListener("change", paint);
  const observer = new MutationObserver(paint);
  observer.observe(select, { childList: true, subtree: true, attributes: true });
  paint();
}

export function bindSelectSheet(
  select: HTMLSelectElement,
  trigger: HTMLButtonElement,
  sheet: HTMLElement,
  list: HTMLElement,
  backdrop: HTMLElement,
): void {
  const close = () => {
    sheet.classList.add("hidden");
    backdrop.classList.add("hidden");
  };
  const paintTrigger = () => {
    const current = [...select.options].find((option) => option.value === select.value);
    trigger.textContent = current?.textContent?.trim() || select.value || "Choose";
  };
  const open = () => {
    renderChoiceButtons(list, optionsFromSelect(select), select.value, (value) => {
      setSelectValue(select, value);
      paintTrigger();
      close();
    });
    sheet.classList.remove("hidden");
    backdrop.classList.remove("hidden");
  };
  trigger.addEventListener("click", open);
  backdrop.addEventListener("click", close);
  select.addEventListener("change", paintTrigger);
  const observer = new MutationObserver(paintTrigger);
  observer.observe(select, { childList: true, subtree: true, attributes: true });
  paintTrigger();
}
