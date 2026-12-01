import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="py-20 text-center">
      <h1 className="text-xl font-semibold text-navy">Pagina non trovata</h1>
      <Link href="/dashboard" className="mt-3 inline-block text-sm text-electric hover:underline">
        Torna alla dashboard
      </Link>
    </div>
  );
}
