import { Icon } from '../ui/index.js';

export function AiGuide({ provider }) {
  return (
    <details className="guide">
      <summary><Icon name="key" size={16} /> {provider === 'claude-code' ? 'How to get a setup-token (Claude subscription)' : 'How to get an Anthropic API key'} <Icon name="chevron" size={16} style={{ marginLeft: 'auto' }} /></summary>
      {provider === 'claude-code' ? (
        <div className="guide-body">
          <p>Uses your Claude <b>Pro/Max</b> plan, with no API billing. Grove runs Claude Code headlessly inside its container with your token.</p>
          <ol>
            <li>On any computer that has Claude Code installed (the Pi does), run <code>claude setup-token</code>.</li>
            <li>Open the URL it prints, sign in with your Claude account and approve. Paste the code it asks for back into the terminal.</li>
            <li>It prints a long-lived token starting with <code>sk-ant-oat01-</code>. Copy it right away; it's shown once.</li>
            <li>Paste it into <b>Subscription token</b> above, press <b>Save changes</b>, then <b>Test connection</b>.</li>
          </ol>
          <div className="notice warn">
            <Icon name="alert" />
            <div>
              Usage counts against your plan's limits, shared with the Claude app, Claude Code and OpenClaw. Treat the token like a password: anyone holding it can use your plan.
              Anthropic's rules for subscription use outside its own apps can change; if it stops working, switch the provider to an API key.
            </div>
          </div>
        </div>
      ) : (
        <div className="guide-body">
          <div className="notice warn">
            <Icon name="alert" />
            <div>A Claude Pro/Max subscription does <b>not</b> include API access. The API is billed separately, per token, from prepaid credits. To use your subscription instead, switch the provider to <b>Claude subscription</b>.</div>
          </div>
          <ol>
            <li>Sign in at <a href="https://console.anthropic.com" target="_blank" rel="noreferrer noopener">console.anthropic.com</a>.</li>
            <li>Open <b>Settings → Billing</b>, add a payment method and buy a small amount of prepaid credit.</li>
            <li>Open <b>Settings → API keys → Create key</b>, name it <code>grove</code> and copy the <code>sk-ant-api03-…</code> key (shown once).</li>
            <li>Optional: set a monthly spend limit under <b>Limits</b>.</li>
            <li>Paste the key above, press <b>Save changes</b>, then <b>Test connection</b>.</li>
          </ol>
        </div>
      )}
    </details>
  );
}
