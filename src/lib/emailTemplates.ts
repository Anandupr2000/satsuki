export const EMAIL_DEFAULTS = {
  orderReceived: {
    subject: 'Your {brand} order {orderNumber}',
    bodyGuest:
      'Hi {name},\n\nThank you for your order {orderNumber}. It is placed, and there is nothing more you need to do.\n\nFollow its progress any time with this private link:\n{trackingLink}\n\nWant all your orders in one place? Create an account here:\n{createAccountLink}\n\nWe will email you again as your order moves along.\n\nWith thanks,\n{brand}',
    // T26. Sent instead of bodyGuest to a shopper who ticked "create an account" and whose account is waiting for a password.
    bodySetup:
      'Hi {name},\n\nThank you for your order {orderNumber}. It is placed, and there is nothing more you need to do.\n\nYou asked us to create an account for you. Choose your password here to finish setting it up:\n{setupLink}\n\nThe link works once and expires after 24 hours. Until you choose a password nobody can sign in to the account.\n\nYou can also follow your order any time with this private link:\n{trackingLink}\n\nWe will email you again as your order moves along.\n\nWith thanks,\n{brand}',
    bodyAccount:
      'Hi {name},\n\nThank you for your order {orderNumber}. It is placed, and there is nothing more you need to do.\n\nFollow its progress any time after logging in:\n{accountOrderLink}\n\nWe will email you again as your order moves along.\n\nWith thanks,\n{brand}',
  },
  passwordReset: {
    subject: 'Reset your {brand} password',
    body: 'Hi {name},\n\nWe received a request to choose a new password for your account. Use this link to set one:\n{resetLink}\n\nThe link works once and expires after an hour. If you did not ask for this, you can ignore this email.\n\n{brand}',
  },
  verifyEmail: {
    subject: 'Confirm your email for {brand}',
    body: 'Hi {name},\n\nPlease confirm your email address so we can keep your orders together:\n{verifyLink}\n\nThe link is valid for 3 days.\n\n{brand}',
  },
  // Starting text of each new back-in-stock draft. {item} is the product (and colour); {productLink} must stay in the body.
  backInStock: {
    subject: 'Back in stock: {item}',
    body: 'Hi there,\n\nGood news: {item} is back in stock.\n\n{productLink}\n\nStock is limited, so it may sell out again.\n\nYou are receiving this once because you asked us to tell you when it returned.',
  },
  // T37. Customer order-status emails. Only sent for real, committed transitions of orders that are genuinely paid
  // (for UPI: after staff confirmed the payment). No delivery dates, couriers or tracking details are ever invented:
  // {shippingDetails} lists only what staff typed on the order, and is left out when empty.
  orderStatus: {
    shipped: {
      subject: 'Your {brand} order {orderNumber} has been dispatched',
      body: 'Hi {name},\n\nYour order {orderNumber} has been dispatched.\n\n{shippingDetails}Follow its progress here:\n{orderLink}\n\nWith thanks,\n{brand}',
    },
    delivered: {
      subject: 'Your {brand} order {orderNumber} is marked as delivered',
      body: 'Hi {name},\n\nYour order {orderNumber} is marked as delivered.\n\nIf anything is not right, just reply to this email and we will help.\n\nYou can see the order here:\n{orderLink}\n\nWith thanks,\n{brand}',
    },
    cancelled: {
      subject: 'Your {brand} order {orderNumber} has been cancelled',
      body: 'Hi {name},\n\nYour order {orderNumber} has been cancelled.\n\nIf you have questions about this, just reply to this email.\n\nYou can see the order here:\n{orderLink}\n\nWith thanks,\n{brand}',
    },
    refunded: {
      subject: 'A refund has been recorded for your {brand} order {orderNumber}',
      body: 'Hi {name},\n\nA refund has been recorded for your order {orderNumber}. How soon it shows in your account depends on your bank or card provider.\n\nYou can see the order here:\n{orderLink}\n\nWith thanks,\n{brand}',
    },
  },
}
export type EmailTemplates = typeof EMAIL_DEFAULTS