"""Transactional email dispatch service for coaching workspace invitations."""

from __future__ import annotations

import asyncio
import html
import logging
import os
import re
import smtplib
import socket
import ssl
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from pathlib import Path
from typing import Any, Dict, Optional

from dotenv import load_dotenv

logger = logging.getLogger(__name__)
BACKEND_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"


class _IPv4SMTP_SSL(smtplib.SMTP_SSL):
    """SMTP_SSL preferring IPv4 to avoid broken IPv6 sockets on Windows hosts."""

    def _get_socket(self, host, port, timeout):
        last_exc: Optional[Exception] = None
        for res in socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM):
            af, socktype, proto, _, sa = res
            sock = None
            try:
                sock = socket.socket(af, socktype, proto)
                if timeout is not None and timeout > 0:
                    sock.settimeout(timeout)
                sock.connect(sa)
                return self.context.wrap_socket(sock, server_hostname=self._host or host)
            except Exception as exc:
                last_exc = exc
                if sock is not None:
                    try:
                        sock.close()
                    except Exception:
                        pass
        if last_exc:
            raise last_exc
        return super()._get_socket(host, port, timeout)


class _IPv4SMTP(smtplib.SMTP):
    """Plain/STARTTLS SMTP preferring IPv4 to avoid broken IPv6 sockets on Windows hosts."""

    def _get_socket(self, host, port, timeout):
        last_exc: Optional[Exception] = None
        for res in socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM):
            af, socktype, proto, _, sa = res
            sock = None
            try:
                sock = socket.socket(af, socktype, proto)
                if timeout is not None and timeout > 0:
                    sock.settimeout(timeout)
                sock.connect(sa)
                return sock
            except Exception as exc:
                last_exc = exc
                if sock is not None:
                    try:
                        sock.close()
                    except Exception:
                        pass
        if last_exc:
            raise last_exc
        return super()._get_socket(host, port, timeout)


def _load_smtp_credentials() -> tuple[str, str]:
    load_dotenv(BACKEND_ENV_PATH, override=False)
    smtp_email = (os.getenv("SMTP_EMAIL") or "").strip()
    raw_password = os.getenv("SMTP_APP_PASSWORD") or ""
    smtp_password = re.sub(r"\s+", "", raw_password).strip()
    return smtp_email, smtp_password


def _authenticate_smtp(server: smtplib.SMTP, smtp_email: str, smtp_password: str) -> None:
    server.ehlo()
    auth_caps = (server.esmtp_features.get("auth") or "").upper().split()
    if "PLAIN" in auth_caps:
        server.auth(
            "PLAIN",
            lambda _challenge=None: f"\0{smtp_email}\0{smtp_password}",
            initial_response_ok=True,
        )
    else:
        server.login(smtp_email, smtp_password)


def verify_smtp_login() -> Dict[str, Any]:
    """Non-destructively verify Gmail SMTP authentication using configured credentials."""
    smtp_email, smtp_password = _load_smtp_credentials()
    if not smtp_email or not smtp_password:
        return {
            "configured": False,
            "authenticated": False,
            "error": "SMTP credentials not configured",
        }
    try:
        try:
            ctx = ssl.create_default_context()
            with _IPv4SMTP_SSL("smtp.gmail.com", 465, timeout=15, context=ctx) as server:
                _authenticate_smtp(server, smtp_email, smtp_password)
            return {"configured": True, "authenticated": True, "transport": "ssl_465", "error": None}
        except smtplib.SMTPAuthenticationError as auth_exc:
            return {
                "configured": True,
                "authenticated": False,
                "transport": "ssl_465",
                "error": f"SMTPAuthenticationError: {auth_exc.smtp_code} {auth_exc.smtp_error.decode('utf-8', errors='replace') if isinstance(auth_exc.smtp_error, bytes) else auth_exc.smtp_error}",
            }
        except Exception as ssl_exc:
            logger.warning(f"[EMAIL] SSL 465 check failed ({type(ssl_exc).__name__}); falling back to STARTTLS 587.")
            with _IPv4SMTP("smtp.gmail.com", 587, timeout=15) as server:
                server.ehlo()
                server.starttls(context=ssl.create_default_context())
                _authenticate_smtp(server, smtp_email, smtp_password)
            return {"configured": True, "authenticated": True, "transport": "starttls_587", "error": None}
    except smtplib.SMTPAuthenticationError as auth_exc:
        return {
            "configured": True,
            "authenticated": False,
            "error": f"SMTPAuthenticationError: {auth_exc.smtp_code} {auth_exc.smtp_error.decode('utf-8', errors='replace') if isinstance(auth_exc.smtp_error, bytes) else auth_exc.smtp_error}",
        }
    except Exception as exc:
        return {
            "configured": True,
            "authenticated": False,
            "error": f"{type(exc).__name__}: {exc}",
        }


def _resolve_frontend_url() -> str:
    explicit = (os.getenv("FRONTEND_URL") or "").strip().rstrip("/")
    if explicit:
        return explicit
    if os.getenv("RENDER"):
        return "https://stephen-by-google.vercel.app"
    return "http://localhost:3000"


def build_invite_url(token: str) -> str:
    frontend_url = _resolve_frontend_url()
    return f"{frontend_url}/join-org?token={token}"


def _send_smtp_sync(
    smtp_email: str,
    smtp_password: str,
    recipient_email: str,
    subject: str,
    plain_body: str,
    html_body: str,
) -> None:
    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = f"Stephen IELTS Coaching <{smtp_email}>"
    msg["To"] = recipient_email
    msg.attach(MIMEText(plain_body, "plain", "utf-8"))
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    try:
        ctx = ssl.create_default_context()
        with _IPv4SMTP_SSL("smtp.gmail.com", 465, timeout=15, context=ctx) as server:
            _authenticate_smtp(server, smtp_email, smtp_password)
            server.sendmail(smtp_email, [recipient_email], msg.as_string())
    except smtplib.SMTPAuthenticationError:
        raise
    except Exception as ssl_exc:
        logger.warning(
            f"[EMAIL] Gmail SSL 465 failed ({type(ssl_exc).__name__}: {ssl_exc}); trying STARTTLS 587."
        )
        with _IPv4SMTP("smtp.gmail.com", 587, timeout=15) as server:
            server.ehlo()
            server.starttls(context=ssl.create_default_context())
            _authenticate_smtp(server, smtp_email, smtp_password)
            server.sendmail(smtp_email, [recipient_email], msg.as_string())


async def send_workspace_invite_email(
    recipient_email: str,
    org_name: str,
    invite_url: str,
    role: str = "student",
    batch_name: Optional[str] = None,
    invited_by_email: Optional[str] = None,
) -> Dict[str, Any]:
    """Dispatch an HTML invitation email via Gmail SSL SMTP when configured.

    Never raises if SMTP credentials are absent or delivery fails; always returns
    a status dictionary with `email_sent` and `invite_url`.
    """
    smtp_email, smtp_password = _load_smtp_credentials()

    if not smtp_email or not smtp_password:
        err_msg = "SMTP_EMAIL / SMTP_APP_PASSWORD not configured in backend/.env"
        logger.info("[EMAIL] SMTP credentials absent; returning shareable invite link.")
        return {
            "email_sent": False,
            "reason": err_msg,
            "email_error": err_msg,
            "invite_url": invite_url,
        }

    safe_org = html.escape(org_name or "Stephen IELTS Coaching")
    safe_role = html.escape(role.capitalize())
    safe_batch = html.escape(batch_name) if batch_name else None
    safe_inviter = html.escape(invited_by_email) if invited_by_email else "Your instructor"
    safe_url = html.escape(invite_url, quote=True)

    batch_line_html = f"<p style=\"margin:6px 0 0;color:#9ca3af;font-size:13px;\">Batch: <strong style=\"color:#f3f4f6;\">{safe_batch}</strong></p>" if safe_batch else ""
    batch_line_txt = f"\nBatch: {batch_name}" if batch_name else ""

    subject = f"Invitation to join {org_name} on Stephen IELTS"
    plain_body = (
        f"Hello,\n\n"
        f"{invited_by_email or 'Your instructor'} invited you to join {org_name} as a {role}.{batch_line_txt}\n\n"
        f"Click the link below to join the coaching workspace and sync your IELTS progress:\n"
        f"{invite_url}\n\n"
        f"This invitation expires in 7 days.\n"
    )
    html_body = f"""<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background:#0a0b0d;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f3f4f6;">
  <div style="max-width:540px;margin:0 auto;background:#121318;border:1px solid #222732;border-radius:16px;padding:32px;">
    <p style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#f43f5e;">Stephen IELTS Workspace</p>
    <h1 style="margin:0 0 12px;font-size:22px;color:#ffffff;">You're invited to {safe_org}</h1>
    <p style="margin:0;color:#9ca3af;font-size:14px;line-height:1.6;">
      <strong style="color:#e5e7eb;">{safe_inviter}</strong> invited you to join this coaching workspace as a <strong style="color:#e5e7eb;">{safe_role}</strong>.
    </p>
    {batch_line_html}
    <div style="margin:28px 0;">
      <a href="{safe_url}" style="display:inline-block;background:#e11d48;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:10px;">
        Join Coaching Workspace
      </a>
    </div>
    <p style="margin:0;color:#6b7280;font-size:12px;line-height:1.5;">
      Once you accept with this email address, your IELTS mock exams, Writing essays, Speaking sessions, and Study Plan progress sync automatically with your instructor.
    </p>
    <p style="margin:14px 0 0;color:#4b5563;font-size:11px;word-break:break-all;">
      Or open this link directly: {safe_url}
    </p>
  </div>
</body>
</html>"""

    try:
        await asyncio.to_thread(
            _send_smtp_sync,
            smtp_email,
            smtp_password,
            recipient_email,
            subject,
            plain_body,
            html_body,
        )
        return {
            "email_sent": True,
            "reason": None,
            "email_error": None,
            "invite_url": invite_url,
        }
    except Exception as exc:
        safe_err = f"{type(exc).__name__}: {exc}".strip()
        logger.warning(f"[EMAIL] Failed dispatching invite via Gmail SMTP: {safe_err}")
        return {
            "email_sent": False,
            "reason": safe_err,
            "email_error": safe_err,
            "invite_url": invite_url,
        }


async def _dispatch_transactional_email(
    recipient_email: str,
    subject: str,
    plain_body: str,
    html_body: str,
) -> Dict[str, Any]:
    smtp_email, smtp_password = _load_smtp_credentials()
    if not smtp_email or not smtp_password:
        err_msg = "SMTP_EMAIL / SMTP_APP_PASSWORD not configured in backend/.env"
        return {"email_sent": False, "reason": err_msg, "email_error": err_msg}
    try:
        await asyncio.to_thread(
            _send_smtp_sync,
            smtp_email,
            smtp_password,
            recipient_email,
            subject,
            plain_body,
            html_body,
        )
        return {"email_sent": True, "reason": None, "email_error": None}
    except Exception as exc:
        safe_err = f"{type(exc).__name__}: {exc}".strip()
        logger.warning(f"[EMAIL] Failed dispatching email via Gmail SMTP: {safe_err}")
        return {"email_sent": False, "reason": safe_err, "email_error": safe_err}


async def send_provisioning_approved_email(
    recipient_email: str,
    org_name: str,
    recipient_name: str,
    role_label: str,
    join_code: str,
    max_students: int,
    max_staff: int,
    monthly_ai_credits: int,
) -> Dict[str, Any]:
    frontend_url = _resolve_frontend_url()
    workspace_url = f"{frontend_url}/org-space"
    safe_org = html.escape(org_name)
    safe_name = html.escape(recipient_name or recipient_email)
    safe_role = html.escape(role_label)
    safe_code = html.escape(join_code)
    safe_url = html.escape(workspace_url, quote=True)

    subject = f"Workspace Activated: {org_name} on Stephen IELTS"
    plain_body = (
        f"Hello {recipient_name or recipient_email},\n\n"
        f"Your enterprise coaching workspace '{org_name}' has been approved and activated.\n"
        f"Role: {role_label}\n"
        f"Secret Student Join Code: {join_code}\n"
        f"Quotas: {max_students} student seats | {max_staff} staff seats | {monthly_ai_credits} AI credits/mo\n\n"
        f"Sign in with this Gmail at: {workspace_url}\n"
    )
    html_body = f"""<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background:#0a0b0d;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f3f4f6;">
  <div style="max-width:560px;margin:0 auto;background:#121318;border:1px solid #222732;border-radius:16px;padding:32px;">
    <p style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#10b981;">Enterprise Provisioning Approved</p>
    <h1 style="margin:0 0 12px;font-size:22px;color:#ffffff;">{safe_org} is Live</h1>
    <p style="margin:0 0 16px;color:#9ca3af;font-size:14px;line-height:1.6;">
      Hello <strong style="color:#ffffff;">{safe_name}</strong>, your Gmail has been provisioned as <strong style="color:#e5e7eb;">{safe_role}</strong>.
    </p>
    <div style="background:#09090b;border:1px solid #27272a;border-radius:12px;padding:16px;margin-bottom:24px;font-size:13px;">
      <div style="margin-bottom:8px;">Student Join Code: <strong style="color:#fbbf24;font-family:monospace;">{safe_code}</strong></div>
      <div style="color:#a1a1aa;">Allocated Quotas: {max_students} students · {max_staff} staff · {monthly_ai_credits} AI credits/month</div>
    </div>
    <a href="{safe_url}" style="display:inline-block;background:#e11d48;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:10px;">
      Open Coaching Command Center
    </a>
  </div>
</body>
</html>"""
    res = await _dispatch_transactional_email(recipient_email, subject, plain_body, html_body)
    return {**res, "workspace_url": workspace_url}


async def send_provisioning_declined_email(
    recipient_email: str,
    institute_name: str,
    reviewer_note: Optional[str] = None,
) -> Dict[str, Any]:
    note_line = f"\nReviewer note: {reviewer_note}" if reviewer_note else ""
    safe_inst = html.escape(institute_name)
    safe_note = html.escape(reviewer_note or "")
    subject = f"Workspace Request Update: {institute_name}"
    plain_body = (
        f"Hello,\n\nThank you for requesting an Enterprise Coaching Workspace for {institute_name}.\n"
        f"Your request was not approved at this time.{note_line}\n"
    )
    html_body = f"""<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background:#0a0b0d;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f3f4f6;">
  <div style="max-width:540px;margin:0 auto;background:#121318;border:1px solid #222732;border-radius:16px;padding:32px;">
    <h1 style="margin:0 0 12px;font-size:20px;color:#ffffff;">Workspace Request Update — {safe_inst}</h1>
    <p style="margin:0;color:#9ca3af;font-size:14px;line-height:1.6;">
      Your enterprise workspace request was declined by the platform administration team.
    </p>
    {f'<p style="margin:14px 0 0;color:#fca5a5;font-size:13px;">Note: {safe_note}</p>' if safe_note else ''}
  </div>
</body>
</html>"""
    return await _dispatch_transactional_email(recipient_email, subject, plain_body, html_body)


async def send_sub_admin_added_email(
    recipient_email: str,
    display_name: str,
    added_by_email: str,
) -> Dict[str, Any]:
    frontend_url = _resolve_frontend_url()
    console_url = f"{frontend_url}/superadmin"
    safe_name = html.escape(display_name or recipient_email)
    safe_adder = html.escape(added_by_email)
    safe_url = html.escape(console_url, quote=True)
    subject = "Platform Sub-Admin Access Granted — Stephen IELTS"
    plain_body = (
        f"Hello {display_name or recipient_email},\n\n"
        f"{added_by_email} granted your Gmail Platform Sub-Admin access.\n"
        f"Sign in at: {console_url}\n"
    )
    html_body = f"""<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background:#0a0b0d;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f3f4f6;">
  <div style="max-width:540px;margin:0 auto;background:#121318;border:1px solid #222732;border-radius:16px;padding:32px;">
    <p style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#f43f5e;">Tier-1 Orchestration Access</p>
    <h1 style="margin:0 0 12px;font-size:20px;color:#ffffff;">Platform Sub-Admin Access Granted</h1>
    <p style="margin:0 0 20px;color:#9ca3af;font-size:14px;line-height:1.6;">
      Hello <strong style="color:#ffffff;">{safe_name}</strong>, <strong style="color:#e5e7eb;">{safe_adder}</strong> added your Gmail as an active Platform Sub-Admin.
    </p>
    <a href="{safe_url}" style="display:inline-block;background:#e11d48;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:10px;">
      Open /superadmin Console
    </a>
  </div>
</body>
</html>"""
    res = await _dispatch_transactional_email(recipient_email, subject, plain_body, html_body)
    return {**res, "console_url": console_url}
