import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Bot, KeyRound, Loader2, Power, PowerOff, RotateCcw } from "lucide-react";
import { getPanel, login, resetSignals, startBot, stopBot } from "@/lib/panel.functions";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "BILLION — Painel" },
      { name: "description", content: "Painel privado do robô de sinais Bac Bo Live para Telegram." },
      { property: "og:title", content: "BILLION — Painel" },
      { property: "og:description", content: "Painel privado do robô de sinais Bac Bo Live para Telegram." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Index,
});

const STORAGE = "billion-key";
const inputCls =
  "w-full rounded-xl border border-input bg-background/60 px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground/70 outline-hidden focus:border-primary/60 focus:ring-3 focus:ring-ring/30 transition";
const btnCls =
  "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold tracking-wide text-primary-foreground transition duration-300 hover:brightness-110 active:scale-[0.98] disabled:opacity-60";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12 font-sans">
      <h1 className="mb-8 text-4xl font-extrabold tracking-[0.3em] text-foreground animate-in fade-in slide-in-from-top-4 duration-700">BILLION</h1>
      <div className="w-full max-w-md">{children}</div>
    </main>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <section className="rounded-3xl border border-border bg-card p-7 shadow-glow animate-in fade-in zoom-in-95 duration-500">{children}</section>;
}

function Index() {
  const [key, setKey] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setKey(localStorage.getItem(STORAGE));
    setReady(true);
  }, []);

  const fetchPanel = useServerFn(getPanel);
  const panel = useQuery({
    queryKey: ["panel", key],
    queryFn: () => fetchPanel({ data: { key: key ?? "" } }),
    enabled: ready,
  });

  if (!ready || panel.isPending) {
    return (
      <Shell>
        <div className="flex justify-center text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      </Shell>
    );
  }
  if (panel.isError) {
    return (
      <Shell>
        <Card>
          <p className="text-center text-sm text-destructive">Não foi possível carregar o painel. Recarregue a página.</p>
        </Card>
      </Shell>
    );
  }
  const p = panel.data;
  if (!p.authorized || !key) {
    return (
      <Shell>
        <KeyCard
          firstTime={!p.hasKey}
          onOk={(k) => {
            localStorage.setItem(STORAGE, k);
            setKey(k);
          }}
        />
      </Shell>
    );
  }
  return (
    <Shell>
      {p.running ? (
        <RunningCard accessKey={key} score={p.score} />
      ) : (
        <ConfigCard accessKey={key} saved={p.saved} score={p.score} />
      )}
    </Shell>
  );
}

const KEY_LEN = 16;

type Score = { greens: number; reds: number; streak: number };

function ScoreLine({ score }: { score: Score }) {
  const total = score.greens + score.reds;
  const rate = total === 0 ? 0 : (score.greens / total) * 100;
  return (
    <p className="text-center text-xs text-muted-foreground">
      Placar: ✅ {score.greens} · ❌ {score.reds}
      {total > 0 ? ` · ${rate.toFixed(1)}%` : " · 0%"}
      {score.streak > 0 ? ` · 🔥 ${score.streak}` : ""}
    </p>
  );
}

function ResetSignalsButton({ accessKey }: { accessKey: string }) {
  const qc = useQueryClient();
  const reset = useServerFn(resetSignals);
  const [msg, setMsg] = useState("");
  const m = useMutation({
    mutationFn: () => reset({ data: { key: accessKey } }),
    onSuccess: (r) => {
      if (r.ok) {
        setMsg("Placar e sinais zerados.");
        qc.invalidateQueries({ queryKey: ["panel"] });
      } else setMsg(r.error ?? "Não foi possível reiniciar.");
    },
    onError: () => setMsg("Erro ao reiniciar. Tente de novo."),
  });
  return (
    <div className="w-full space-y-2">
      <button
        type="button"
        onClick={() => {
          setMsg("");
          m.mutate();
        }}
        disabled={m.isPending}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-secondary/60 px-4 py-3 text-sm font-bold text-foreground transition duration-300 hover:bg-secondary disabled:opacity-60"
      >
        {m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
        Reiniciar sinais (zerar placar)
      </button>
      {msg && <p className="text-center text-xs text-muted-foreground">{msg}</p>}
    </div>
  );
}

function KeyCard({ firstTime, onOk }: { firstTime: boolean; onOk: (k: string) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const doLogin = useServerFn(login);
  const m = useMutation({
    mutationFn: (k: string) => doLogin({ data: { key: k } }),
    onSuccess: (r, k) => {
      if (r.ok) return onOk(k);
      setError("Key inválida.");
      setValue("");
    },
    onError: () => setError("Erro ao verificar. Tente de novo."),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (value.length !== KEY_LEN) return setError(`A key tem ${KEY_LEN} caracteres.`);
    m.mutate(value);
  };
  return (
    <Card>
      <div className="mb-6 flex flex-col items-center text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-primary">
          <KeyRound className="h-7 w-7" />
        </div>
        <h2 className="text-lg font-bold text-foreground">{firstTime ? "Crie sua key de acesso" : "Digite sua key"}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {firstTime ? "A primeira key digitada vira a key de acesso do painel." : "Só a key de acesso libera o painel."}
        </p>
      </div>
      <form onSubmit={submit} className="space-y-5">
        <label className="relative block cursor-text">
          <input
            aria-label="Key de acesso"
            autoFocus
            autoComplete="off"
            maxLength={KEY_LEN}
            className="absolute inset-0 h-full w-full opacity-0"
            value={value}
            onChange={(e) => {
              setError("");
              setValue(e.target.value.replace(/\s/g, "").slice(0, KEY_LEN));
            }}
          />
          <div className="grid grid-cols-8 gap-2">
            {Array.from({ length: KEY_LEN }, (_, i) => {
              const filled = i < value.length;
              const active = i === value.length;
              return (
                <div
                  key={i}
                  className={`flex aspect-square items-center justify-center rounded-xl border transition-all duration-300 ${
                    active ? "scale-105 border-primary bg-primary/10" : filled ? "border-primary/40 bg-secondary" : "border-border bg-background/50"
                  }`}
                >
                  <span className={`h-2.5 w-2.5 rounded-full bg-primary transition-all duration-300 ${filled ? "scale-100 opacity-100" : "scale-0 opacity-0"}`} />
                </div>
              );
            })}
          </div>
        </label>
        {error && <p className="text-center text-sm text-destructive animate-in fade-in">{error}</p>}
        <button type="submit" className={btnCls} disabled={m.isPending || value.length !== KEY_LEN}>
          {m.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Entrar
        </button>
      </form>
    </Card>
  );
}

type Saved = { botToken: boolean; chatId: boolean; lynxKey: boolean; betUrl: boolean };

function ConfigCard({ accessKey, saved, score }: { accessKey: string; saved: Saved; score: Score }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ botToken: "", chatId: "", lynxKey: "", betUrl: "" });
  const [error, setError] = useState("");
  const start = useServerFn(startBot);
  const m = useMutation({
    mutationFn: () => start({ data: { key: accessKey, ...form } }),
    onSuccess: (r) => (r.ok ? qc.invalidateQueries({ queryKey: ["panel"] }) : setError(r.error ?? "Erro ao ligar.")),
    onError: () => setError("Erro ao ligar. Tente de novo."),
  });
  const fields: { k: keyof typeof form; label: string; ph: string; secret?: boolean }[] = [
    { k: "botToken", label: "Token do bot do Telegram", ph: "123456:ABC-DEF...", secret: true },
    { k: "chatId", label: "Chat ID do canal", ph: "-100123456789" },
    { k: "lynxKey", label: "Key da API LynxMetrics", ph: "sk-lynx...", secret: true },
    { k: "betUrl", label: "Link da página de apostas", ph: "https://..." },
  ];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const missing = fields.some((f) => !form[f.k].trim() && !saved[f.k]);
    if (missing) return setError("Preencha todos os campos.");
    m.mutate();
  };
  return (
    <Card>
      <h2 className="mb-1 text-center text-lg font-bold text-foreground">Configurar robô</h2>
      <p className="mb-2 text-center text-sm text-muted-foreground">Preencha tudo e clique em Ligar.</p>
      <div className="mb-4">
        <ScoreLine score={score} />
      </div>
      <form onSubmit={submit} className="space-y-4">
        {fields.map((f) => (
          <label key={f.k} className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">{f.label}</span>
            <input
              className={inputCls}
              type={f.secret ? "password" : "text"}
              placeholder={saved[f.k] ? "Salvo — deixe em branco para manter" : f.ph}
              value={form[f.k]}
              onChange={(e) => setForm({ ...form, [f.k]: e.target.value })}
              autoComplete="off"
            />
          </label>
        ))}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <button type="submit" className={btnCls} disabled={m.isPending}>
          {m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Power className="h-4 w-4" />}
          {m.isPending ? "Verificando..." : "Ligar"}
        </button>
      </form>
      <div className="mt-3">
        <ResetSignalsButton accessKey={accessKey} />
      </div>
    </Card>
  );
}

const ROBOT_TEXT = "Fui ligado com sucesso! Já estou analisando a mesa e mandando os sinais no seu canal.";

function RunningCard({ accessKey, score }: { accessKey: string; score: Score }) {
  const qc = useQueryClient();
  const stop = useServerFn(stopBot);
  const [shown, setShown] = useState("");
  useEffect(() => {
    let i = 0;
    const t = setInterval(() => {
      i++;
      setShown(ROBOT_TEXT.slice(0, i));
      if (i >= ROBOT_TEXT.length) clearInterval(t);
    }, 28);
    return () => clearInterval(t);
  }, []);
  const m = useMutation({
    mutationFn: () => stop({ data: { key: accessKey } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["panel"] }),
  });
  return (
    <Card>
      <div className="flex flex-col items-center text-center">
        <div className="relative mb-6 animate-in zoom-in-50 duration-700">
          <span className="absolute inset-0 animate-ping rounded-full bg-primary/25" />
          <div className="animate-talk relative flex h-20 w-20 items-center justify-center rounded-full border border-primary/40 bg-primary/15 text-primary">
            <Bot className="h-10 w-10" />
          </div>
        </div>
        <div className="relative min-h-[4.5rem] w-full rounded-2xl bg-secondary px-4 py-3 text-sm text-foreground animate-in fade-in slide-in-from-bottom-2 duration-500">
          <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-secondary" />
          <span className="relative">{shown}</span>
          {shown.length < ROBOT_TEXT.length && <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-primary align-middle" />}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Pode fechar o site: continuo rodando no servidor.</p>
        <div className="mt-3">
          <ScoreLine score={score} />
        </div>
        <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-success">
          <span className="h-2 w-2 animate-pulse rounded-full bg-success" /> Online
        </div>
        <div className="mt-7 w-full space-y-3">
          <ResetSignalsButton accessKey={accessKey} />
          <button
            onClick={() => m.mutate()}
            disabled={m.isPending}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm font-bold text-destructive transition duration-300 hover:bg-destructive/20 disabled:opacity-60"
          >
            {m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PowerOff className="h-4 w-4" />}
            Desligar
          </button>
        </div>
      </div>
    </Card>
  );
}
