import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FolderKanban, ListTodo, Search, User, X } from 'lucide-react';
import { api } from '@/lib/api';

interface SearchResults {
  projects: Array<{ id: string; code: string; name: string; status: string }>;
  tasks: Array<{ id: string; code: string; title: string; status: string }>;
  users: Array<{ id: string; employeeId: string; fullName: string; designation?: string }>;
}

export function QuickSearchModal({ basePrefix = '' }: { basePrefix?: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchResults>({ projects: [], tasks: [], users: [] });
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!open || !q.trim()) {
      setResults({ projects: [], tasks: [], users: [] });
      return;
    }
    const timer = setTimeout(() => {
      api
        .get<SearchResults>(`/search?q=${encodeURIComponent(q.trim())}`)
        .then(setResults)
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [q, open]);

  const go = (path: string) => {
    setOpen(false);
    setQ('');
    navigate(path);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-subtle bg-surface text-xs text-muted hover:text-main cursor-pointer"
      >
        <Search className="h-3.5 w-3.5" />
        <span>Quick Search</span>
        <kbd className="px-1.5 py-0.5 text-[10px] rounded bg-panel border border-subtle font-mono">
          Ctrl+K
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-start justify-center pt-20 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-subtle bg-surface shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-subtle">
              <Search className="h-4 w-4 text-muted shrink-0" />
              <input
                autoFocus
                placeholder="Search projects, tasks, or team members..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="flex-1 bg-transparent text-sm text-main outline-none"
              />
              <button type="button" onClick={() => setOpen(false)} className="text-muted hover:text-main">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-3 space-y-3 text-xs">
              {!q.trim() ? (
                <p className="text-center text-muted py-6">
                  Type a project code, task title, or employee name...
                </p>
              ) : results.projects.length === 0 &&
                results.tasks.length === 0 &&
                results.users.length === 0 ? (
                <p className="text-center text-muted py-6">No matching results found.</p>
              ) : (
                <>
                  {results.projects.length > 0 && (
                    <div className="space-y-1">
                      <p className="px-2 text-[10px] font-semibold uppercase text-muted">Projects</p>
                      {results.projects.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => go(`${basePrefix}/projects/${p.id}`)}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-muted-surface text-left"
                        >
                          <FolderKanban className="h-4 w-4 text-[#6347F5] shrink-0" />
                          <span className="font-mono text-blue-500">{p.code}</span>
                          <span className="text-main font-medium truncate">{p.name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {results.tasks.length > 0 && (
                    <div className="space-y-1">
                      <p className="px-2 text-[10px] font-semibold uppercase text-muted">Tasks</p>
                      {results.tasks.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => go(`${basePrefix}/tasks/${t.id}`)}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-muted-surface text-left"
                        >
                          <ListTodo className="h-4 w-4 text-emerald-500 shrink-0" />
                          <span className="font-mono text-blue-500">{t.code}</span>
                          <span className="text-main font-medium truncate">{t.title}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {results.users.length > 0 && (
                    <div className="space-y-1">
                      <p className="px-2 text-[10px] font-semibold uppercase text-muted">People</p>
                      {results.users.map((u) => (
                        <div
                          key={u.id}
                          className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left"
                        >
                          <User className="h-4 w-4 text-amber-500 shrink-0" />
                          <span className="font-mono text-muted">{u.employeeId}</span>
                          <span className="text-main font-medium">{u.fullName}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
