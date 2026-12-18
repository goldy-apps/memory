// Goldy Account verification email candidate. No imports with credentials or side effects.
const VERIFY_URL = 'https://goldy-apps.github.io/account/verify/';
const LOGO_URL = 'https://goldy-apps.github.io/brand-logo.svg';
const SUBJECT = '验证邮箱 / Verify your email — Goldy Account';
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function assertVerificationLink(link, expectedApiKey) {
  const url = new URL(link);
  if (url.origin + url.pathname !== VERIFY_URL || url.username || url.password || url.hash ||
      url.searchParams.getAll('mode').length !== 1 || url.searchParams.get('mode') !== 'verifyEmail' ||
      url.searchParams.getAll('oobCode').length !== 1 || !url.searchParams.get('oobCode') ||
      url.searchParams.getAll('apiKey').length !== 1 || !expectedApiKey || url.searchParams.get('apiKey') !== expectedApiKey ||
      url.searchParams.has('tenantId')) throw new Error('Unexpected Firebase verification link');
  return link; // preserve original code and parameters exactly
}
export function buildVerificationMail(link, expectedApiKey) {
  assertVerificationLink(link, expectedApiKey);
  const href = escapeHtml(link);
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Goldy Account</title></head><body style="margin:0;background:#faf1e6;color:#62451e;font-family:Arial,sans-serif;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#faf1e6"><tr><td align="center" style="padding:28px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#fffdf9;border:1px solid #e7d3a9;border-radius:20px"><tr><td align="center" style="padding:28px 24px 8px"><img src="${LOGO_URL}" width="96" height="96" alt="Goldy Apps" style="display:block;margin:0 auto 12px"><strong style="font-size:21px;color:#805c24">Goldy Apps</strong><p style="margin:6px 0;color:#876b49">Goldy Account</p></td></tr><tr><td align="center" style="padding:18px 24px"><h1 style="margin:0;font-size:23px">邮箱验证</h1><p lang="en" style="margin:7px 0 0;color:#876b49">Verify your email</p></td></tr><tr><td style="padding:0 28px;line-height:1.7"><p>请点击下方按钮验证您的邮箱地址，完成账号注册。</p><p lang="en" style="font-size:14px">Please tap the button below to verify your email address and complete your sign-up.</p></td></tr><tr><td align="center" style="padding:18px 24px 24px"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td bgcolor="#a47a37" style="border-radius:24px;text-align:center"><a href="${href}" style="display:inline-block;padding:14px 22px;color:#ffffff;font-weight:bold;text-decoration:none;border-radius:24px">验证邮箱 / Verify Email</a></td></tr></table></td></tr><tr><td align="center" style="padding:0 24px 24px;color:#776246;font-size:12px;line-height:1.6">如果您未注册此账户，请忽略此邮件。<br><span lang="en">If you did not register, please ignore this email.</span><hr style="border:0;border-top:1px solid #e7d3a9;margin:20px 0">一个 Goldy 账户，通用于 Goldy 系列应用。<br><span lang="en">One Goldy Account across Goldy Apps.</span></td></tr></table></td></tr></table></body></html>`;
  // Accessibility fallback for clients that cannot render HTML; the URL is intentionally present only in plain text.
  const text = `Goldy Account\n邮箱验证 / Verify your email\n请点击链接验证您的邮箱地址。\nPlease verify your email address:\n${link}\n如果您未注册此账户，请忽略此邮件。\nIf you did not register, please ignore this email.`;
  return {subject:SUBJECT,html,text};
}
// Adapter expects Firebase Admin Auth and AWS SDK v3 SESv2 client + SendEmailCommand.
// Test-only until delivery, quota, durable abuse controls and registration integration are approved.
export function createCandidateVerificationSender({auth,ses,SendEmailCommand,fromEmail,expectedApiKey,testRecipient,enabled=false,clock=Date.now}) {
  const attempts=new Map(); let active=false;
  const send = async ({idToken}={}) => {
    if (!enabled || !fromEmail || !testRecipient || !expectedApiKey) throw new Error('Candidate mail is disabled');
    if (typeof idToken !== 'string' || !idToken || idToken.length>12000) throw new Error('Authentication required');
    const decoded=await auth.verifyIdToken(idToken,true);
    if(decoded.aud!=='goldy-apps-account'||decoded.iss!=='https://securetoken.google.com/goldy-apps-account'||!decoded.uid)throw new Error('Wrong Firebase project');
    const user=await auth.getUser(decoded.uid);
    if(user.disabled||user.emailVerified||!user.email||user.email.toLowerCase()!==testRecipient.toLowerCase())throw new Error('Not an eligible test recipient');
    // Single approved recipient; at most one attempt per minute. No HTTP exposure in this candidate.
    const now=clock(); if(active||now-(attempts.get(user.uid)??-Infinity)<60000)throw new Error('Retry later');
    active=true;attempts.set(user.uid,now);
    try {
      const link=await auth.generateEmailVerificationLink(user.email,{url:'https://goldy-apps.github.io/',handleCodeInApp:false});
      const mail=buildVerificationMail(link,expectedApiKey);
      const result=await ses.send(new SendEmailCommand({FromEmailAddress:fromEmail,Destination:{ToAddresses:[user.email]},Content:{Simple:{Subject:{Data:mail.subject,Charset:'UTF-8'},Body:{Html:{Data:mail.html,Charset:'UTF-8'},Text:{Data:mail.text,Charset:'UTF-8'}}}}}));
      if(!result?.MessageId)throw new Error('SES did not confirm acceptance');
      return {status:'accepted_by_ses',messageId:result.MessageId};
    } finally { active=false; }
  };return {send};
}
