export function ActionNotice({
  saved,
  error,
}: {
  saved?: string | string[];
  error?: string | string[];
}) {
  const success = Array.isArray(saved) ? saved[0] : saved;
  const failure = Array.isArray(error) ? error[0] : error;
  if (!success && !failure) return null;

  return (
    <div
      className={`mb-5 rounded-xl border px-4 py-3 text-sm ${
        failure
          ? "border-rose-200 bg-rose-50 text-rose-700"
          : "border-emerald-200 bg-emerald-50 text-emerald-800"
      }`}
    >
      {failure ?? success}
    </div>
  );
}
