export function StampDots({ count, target }: { count: number; target: number }) {
  return (
    <div className="my-3 grid grid-cols-5 gap-2" aria-label={`${count} dari ${target} stempel`}>
      {Array.from({ length: target }, (_, i) => (
        <span key={i} className={`aspect-square rounded-full ${i < count ? "bg-teal-700" : "border-2 border-dashed border-stone-300"}`} />
      ))}
    </div>
  );
}
