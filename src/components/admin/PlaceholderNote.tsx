export function PlaceholderNote() {
    return (
      <p style={{ opacity: 0.75, margin: '0 0 1rem' }}>
        You can use these placeholders: {'{name}'}, {'{brand}'}, {'{orderNumber}'}, {'{trackingLink}'}, {'{createAccountLink}'},{' '}
        {'{accountOrderLink}'}, {'{resetLink}'} and {'{verifyLink}'}. The back-in-stock email uses {'{brand}'}, {'{item}'} and {'{productLink}'}. Each is replaced when the email is sent.
      </p>
    )
  }