# Security policy

## Supported versions
Security fixes are applied to the active default branch. Production releases must use a reviewed release tag and current dependencies.

## Reporting a vulnerability
Do not open a public issue containing exploit details, customer data, credentials or production URLs. Report suspected vulnerabilities privately to the repository owner through GitHub's private vulnerability reporting feature, if enabled, or to **[security contact to be configured]**.

Include the affected component, impact, reproduction steps and any safe proof of concept. Do not access, modify or exfiltrate another person's data.

## Response process
1. Acknowledge receipt and establish a private communication channel.
2. Reproduce in an isolated environment using synthetic data.
3. Assess severity, affected versions and exposure.
4. Prepare and test a fix, rotate exposed secrets if applicable, and assess notification obligations.
5. Release the fix and publish an advisory after coordinated disclosure.

Never send credentials, API keys, payment data or identity documents in a vulnerability report.
