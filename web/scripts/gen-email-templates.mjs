// Gera os e-mails do Supabase Auth no design "Receituário" (DESIGN.md).
// Uso: node scripts/gen-email-templates.mjs  -> supabase/templates/*.html
import { writeFileSync, mkdirSync } from "node:fs";

const SITE = "https://app.smillicos.com.br";
const C = { paper: "#f7f6fa", sheet: "#ffffff", ink: "#1f1b2e", muted: "#625c78", brand: "#6d4fd8", soft: "#eeeaf7", rule: "#e3dff0" };

const layout = ({ preheader, title, body, button, link, note }) => `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>${title}</title></head>
<body style="margin:0;padding:0;background:${C.paper};font-family:'Public Sans',-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:${C.ink};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper};padding:32px 16px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:${C.sheet};border:1px solid ${C.rule};border-radius:16px;">
<tr><td style="padding:28px 28px 20px;border-bottom:1px solid ${C.rule};">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:10px;"><img src="${SITE}/brand/icone-192.png" width="36" height="36" alt="" style="display:block;border-radius:8px;"></td>
<td style="font-size:20px;font-weight:700;letter-spacing:-0.02em;color:${C.ink};">SmillicOS</td></tr></table></td></tr>
<tr><td style="padding:28px;">
<h1 style="margin:0 0 12px;font-size:22px;line-height:30px;font-weight:600;letter-spacing:-0.02em;color:${C.ink};">${title}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:24px;color:${C.ink};">${body}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${C.brand};border-radius:10px;">
<a href="${link}" style="display:inline-block;padding:13px 24px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">${button}</a></td></tr></table>
<p style="margin:24px 0 4px;font-size:13px;line-height:20px;color:${C.muted};">Se o botão não abrir, copie este endereço no navegador:</p>
<p style="margin:0;font-size:12px;line-height:18px;word-break:break-all;"><a href="${link}" style="color:${C.brand};">${link}</a></p>
</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid ${C.rule};font-size:12px;line-height:18px;color:${C.muted};">${note}</td></tr>
</table>
<p style="margin:16px 0 0;font-size:12px;color:${C.muted};">SmillicOS · gestão para clínicas odontológicas</p>
</td></tr></table></body></html>`;

const T = {
  confirmation: { preheader: "Confirme seu e-mail para ativar a conta.", title: "Confirme seu e-mail", body: "Falta só um passo para ativar sua conta no SmillicOS. Toque no botão abaixo para confirmar este e-mail.", button: "Confirmar e-mail", link: "{{ .ConfirmationURL }}", note: "Não criou uma conta? Ignore esta mensagem, nada será feito." },
  recovery: { preheader: "Crie uma nova senha.", title: "Crie uma nova senha", body: "Recebemos um pedido para trocar a senha da sua conta. O botão abaixo leva à tela de nova senha.", button: "Criar nova senha", link: "{{ .ConfirmationURL }}", note: "Não pediu a troca? Ignore esta mensagem: sua senha atual continua valendo." },
  magic_link: { preheader: "Seu link de acesso.", title: "Seu link de acesso", body: "Toque no botão para entrar no SmillicOS, sem digitar senha.", button: "Entrar", link: "{{ .ConfirmationURL }}", note: "Não pediu este acesso? Ignore esta mensagem." },
  email_change: { preheader: "Confirme o novo e-mail.", title: "Confirme o novo e-mail", body: "Pediram para trocar o e-mail da conta de {{ .Email }} para {{ .NewEmail }}. Confirme para concluir.", button: "Confirmar troca", link: "{{ .ConfirmationURL }}", note: "Não reconhece este pedido? Ignore esta mensagem e troque sua senha." },
  invite: { preheader: "Você foi convidado para o SmillicOS.", title: "Você foi convidado", body: "Criaram um acesso para você no SmillicOS. Toque no botão para aceitar o convite e definir sua senha.", button: "Aceitar convite", link: "{{ .ConfirmationURL }}", note: "Não esperava este convite? Ignore esta mensagem." },
};

mkdirSync("supabase/templates", { recursive: true });
for (const [name, t] of Object.entries(T)) writeFileSync(`supabase/templates/${name}.html`, layout(t));
console.log("ok", Object.keys(T).join(", "));
