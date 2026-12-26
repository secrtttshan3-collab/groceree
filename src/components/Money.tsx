/** Lets the amount in a phrase be shown larger, in any language: "₱365 per kilo", "Total ₱684". */
export const Money = ({ children }: { children: string }) =>
  <>{children.split(/(₱[\d,.]*\d)/).map((part, i) => i % 2 ? <b key={i}>{part}</b> : part)}</>;
