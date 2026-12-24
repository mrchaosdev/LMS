/** Thanh tiến độ. Luôn đặt cạnh câu nêu số bằng chữ, nên bản thân nó ẩn với trình đọc. */
type Props = { value: number; max: number; className?: string; onBrand?: boolean };

export function Meter({ value, max, className = "", onBrand = false }: Props) {
  const width = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <svg className={`block h-2 w-full ${className}`} viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
      <rect className={onBrand ? "fill-mid" : "fill-line"} width="100" height="10" />
      <rect className={onBrand ? "fill-signal" : "fill-brand"} width={width} height="10" />
    </svg>
  );
}
