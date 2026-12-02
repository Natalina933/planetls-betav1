"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { Button } from "@/components/ui/Button/Button";
import { Input } from "@/components/ui/Input/Input";
import styles from "./AdminMfa.module.scss";

type Factor = { id: string; label: string };
type Result = {
  verified?: boolean;
  error?: string;
  canEnroll?: boolean;
  factors?: Factor[];
  qr?: string;
  setupKey?: string;
  factorId?: string;
};

export function AdminMfaForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [factorId, setFactorId] = useState("");
  const [canEnroll, setCanEnroll] = useState(false);
  const [setup, setSetup] = useState<{ qr: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!setup) return;
    return () => URL.revokeObjectURL(setup.qr);
  }, [setup]);

  async function send(action: "list" | "enroll" | "verify") {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/administration-mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, password, factorId, code }),
      });
      const result = await response.json() as Result;
      if (!response.ok) {
        setError(result.error || "Vérification indisponible. Réessayez.");
        if (action === "verify") setCode("");
        return;
      }
      if (result.verified) {
        setPassword("");
        setSetup(null);
        router.replace("/dashboard/admin");
        router.refresh();
        return;
      }
      if (action === "list") {
        setFactors(result.factors ?? []);
        setFactorId(result.factors?.[0]?.id ?? "");
        setCanEnroll(result.canEnroll === true);
      } else if (result.qr && result.setupKey && result.factorId) {
        const bytes = Uint8Array.from(atob(result.qr), (character) => character.charCodeAt(0));
        const qr = URL.createObjectURL(new Blob([bytes], { type: "image/svg+xml" }));
        setSetup({ qr, key: result.setupKey });
        setFactors([{ id: result.factorId, label: "Nouvelle application d’authentification" }]);
        setFactorId(result.factorId);
      }
    } catch {
      setError("Vérification indisponible. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(factorId ? "verify" : factors && canEnroll ? "enroll" : "list");
  }

  return (
    <>
      <form className={styles.form} onSubmit={submit} aria-busy={busy}>
        <Input id="mfa-password" label="Confirmez votre mot de passe" type="password"
          autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        {setup && (
          <div className={styles.setup}>
            <p>Scannez ce QR code dans votre application d’authentification, ou saisissez la clé de configuration.</p>
            <Image src={setup.qr} alt="QR code de configuration TOTP" width={180} height={180} unoptimized />
            <code>{setup.key}</code>
          </div>
        )}
        {factors && factors.length > 1 && (
          <label htmlFor="mfa-factor">
            Application d’authentification
            <select id="mfa-factor" value={factorId} onChange={(event) => setFactorId(event.target.value)}>
              {factors.map((factor) => <option key={factor.id} value={factor.id}>{factor.label}</option>)}
            </select>
          </label>
        )}
        {factorId && (
          <Input id="mfa-code" label="Code à six chiffres" autoComplete="one-time-code" inputMode="numeric"
            value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            pattern="[0-9]{6}" required />
        )}
        {factors?.length === 0 && !canEnroll && (
          <p>Votre compte n’a pas de facteur utilisable. Suivez la procédure de récupération ci-dessous.</p>
        )}
        {error && <p role="alert">{error}</p>}
        {(!factors || canEnroll || factorId) && (
          <Button type="submit" disabled={busy}>
            {busy ? "Vérification en cours…" : factorId ? "Vérifier le code" : factors ? "Configurer une application" : "Continuer"}
          </Button>
        )}
      </form>
      <details>
        <summary>Appareil perdu ou application indisponible</summary>
        <p>Utilisez votre second facteur déjà enregistré. Si aucun facteur ne fonctionne, passez par la procédure
          de récupération administrative hors application avant de réessayer.</p>
      </details>
      <Button variant="outline" disabled={busy} onClick={() => void signOut({ redirectTo: "/login" })}>
        Se déconnecter
      </Button>
    </>
  );
}
