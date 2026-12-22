import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

export const LEGAL_CONTACT_EMAIL = 'info.upmark.in@gmail.com';
export const LEGAL_EFFECTIVE_DATE = '22 December 2026';

export interface LegalSection {
  id: string;
  title: string;
  body: ReactNode;
}

interface LegalLayoutProps {
  title: string;
  documentTitle: string;
  intro: ReactNode;
  sections: LegalSection[];
}

/** Shared, plain, readable layout for /privacy and /terms (public pages, no login). */
export function LegalLayout({ title, documentTitle, intro, sections }: LegalLayoutProps) {
  useEffect(() => {
    const previous = document.title;
    document.title = documentTitle;
    window.scrollTo(0, 0);
    return () => {
      document.title = previous;
    };
  }, [documentTitle]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-4">
          <Link to="/" className="flex items-center gap-2" aria-label="Loctimize home">
            <img src="/loctimize-logo-header.png" alt="Loctimize" className="h-8 w-auto" />
          </Link>
          <nav className="flex items-center gap-4 text-sm font-semibold">
            <Link to="/privacy" className="text-slate-600 hover:text-blue-700">
              Privacy
            </Link>
            <Link to="/terms" className="text-slate-600 hover:text-blue-700">
              Terms
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-5 py-10 sm:py-14">
        <h1 className="text-3xl font-extrabold tracking-tight text-[#04143c] sm:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-slate-500">Effective date: {LEGAL_EFFECTIVE_DATE}</p>
        <div className="mt-6 space-y-4 text-[15px] leading-7 text-slate-700">{intro}</div>

        <nav aria-label="Contents" className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Contents</p>
          <ol className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-blue-700 hover:underline">
                  {i + 1}. {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="mt-10 space-y-10">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className="scroll-mt-6">
              <h2 className="text-xl font-bold text-[#04143c]">
                {i + 1}. {s.title}
              </h2>
              <div className="legal-body mt-3 space-y-3 text-[15px] leading-7 text-slate-700 [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_strong]:text-slate-900 [&_ul]:space-y-1.5">
                {s.body}
              </div>
            </section>
          ))}
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-slate-500">
          <span>© {new Date().getFullYear()} Loctimize</span>
          <span>
            Questions? <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="text-blue-700 hover:underline">{LEGAL_CONTACT_EMAIL}</a>
          </span>
        </div>
      </footer>
    </div>
  );
}
