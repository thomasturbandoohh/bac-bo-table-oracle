CREATE TABLE public.bot_config (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  access_key_hash text,
  bot_token text,
  chat_id text,
  lynx_key text,
  bet_url text,
  running boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.bot_state (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_round_id text,
  last_settled_at text,
  open_signal jsonb,
  wait_rounds int NOT NULL DEFAULT 0,
  greens int NOT NULL DEFAULT 0,
  reds int NOT NULL DEFAULT 0,
  streak int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.bot_config (id) VALUES (1);
INSERT INTO public.bot_state (id) VALUES (1);
ALTER TABLE public.bot_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bot_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bot_config FROM anon, authenticated;
REVOKE ALL ON public.bot_state FROM anon, authenticated;
GRANT ALL ON public.bot_config TO service_role;
GRANT ALL ON public.bot_state TO service_role;