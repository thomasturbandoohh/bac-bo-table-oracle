import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Bot, KeyRound, Loader2, Power, PowerOff } from "lucide-react";
import { getPanel, login, startBot, stopBot } from "@/lib/panel.functions";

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
  "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold tracking-wide text-primary-foreground transition hover:brightness-110 disabled:opacity-60";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12 font-sans">
      <h1 className="mb-8 text-3xl font-bold tracking-[0.35em] text-primary">BILLION</h1>
      <div className="w-full max-w-md">{children}</div>
    </main>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <section className="rounded-3xl border border-border bg-card p-7 shadow-glow">{children}</section>;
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
  return <Shell>{p.running ? <RunningCard accessKey={key} /> : <ConfigCard accessKey={key} saved={p.saved} />}</Shell>;
}

function KeyCard({ firstTime, onOk }: { firstTime: boolean; onOk: (k: string) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const doLogin = useServerFn(login);
  const m = useMutation({
    mutationFn: (k: string) => doLogin({ data: { key: k } }),
    onSuccess: (r, k) => (r.ok ? onOk(k) : setError("Key inválida.")),
    onError: () => setError("Erro ao verificar. Tente de novo."),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (value.trim().length < 4) return setError("A key precisa ter pelo menos 4 caracteres.");
    m.mutate(value.trim());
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
      <form onSubmit={submit} className="space-y-4">
        <input aria-label="Key de acesso" type="password" className={inputCls} placeholder="Sua key" value={value} onChange={(e) => setValue(e.target.value)} />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <button type="submit" className={btnCls} disabled={m.isPending}>
          {m.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Entrar
        </button>
      </form>
    </Card>
  );
}

type Saved = { botToken: boolean; chatId: boolean; lynxKey: boolean; betUrl: boolean };

function ConfigCard({ accessKey, saved }: { accessKey: string; saved: Saved }) {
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
      <p className="mb-6 text-center text-sm text-muted-foreground">Preencha tudo e clique em Ligar.</p>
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
    </Card>
  );
}

function RunningCard({ accessKey }: { accessKey: string }) {
  const qc = useQueryClient();
  const stop = useServerFn(stopBot);
  const m = useMutation({
    mutationFn: () => stop({ data: { key: accessKey } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["panel"] }),
  });
  return (
    <Card>
      <div className="flex flex-col items-center text-center">
        <div className="relative mb-5">
          <span className="absolute inset-0 animate-ping rounded-full bg-success/25" />
          <div className="relative flex h-20 w-20 items-center justify-center rounded-full border border-success/40 bg-success/10 text-success">
            <Bot className="h-10 w-10" />
          </div>
        </div>
        <h2 className="text-xl font-bold text-foreground">Robô ligado com sucesso!</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Já estou analisando a mesa e mandando os sinais no seu canal. Pode fechar o site: continuo rodando no servidor.
        </p>
        <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-success">
          <span className="h-2 w-2 rounded-full bg-success" /> Online
        </div>
        <button
          onClick={() => m.mutate()}
          disabled={m.isPending}
          className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm font-bold text-destructive transition hover:bg-destructive/20 disabled:opacity-60"
        >
          {m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PowerOff className="h-4 w-4" />}
          Desligar
        </button>
      </div>
    </Card>
  );
}
