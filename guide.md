# SATSUKI Store: Operator's Guide

For the people who run the shop day to day. No technical knowledge is needed. If something here says "ask your developer", it is something only they can do.

Your admin area is at **your website address followed by `/admin`** (for example `https://your-site.com/admin`).

---

## 1. Your day at a glance

**Every day (5 to 10 minutes)**
1. Sign in and open the **Dashboard**. Check for new orders and anything marked "Needs a look".
2. Open **Orders** and move each paid order forward: Paid → Packed → Shipped → Delivered.
3. Check **Payment screenshots** for any UPI payments waiting to be confirmed.

**Now and then**
- Add new products and put them in a collection.
- Change the order of collections on the home page.
- Check that your emails are going out (section 9).

**Never needed for daily work**: Audit log, Errors, Observability. They are there if something goes wrong (section 12).

---

## 2. Signing in

1. Go to `/admin` on your site and enter your email and password.
2. First time? You will have received an **invitation email**. Open the link (it works once and expires after 24 hours) and choose your password.
3. Forgot your password? Use **Forgot password** on the sign-in page.
4. For safety you are signed out automatically after a while. Just sign in again.

Use a strong password and never share your account. Each person should have their own.

---

## 3. Finding your way around

The left menu is grouped. You only see what your role allows.

| Menu group | What is in it |
|---|---|
| **Content** | Home page, Site settings (brand, menu, footer, colours, SEO), Account and order tracking, Email settings, File storage |
| **Collections** | Products, Collections, Media (your uploaded pictures), Orders, Subscribers |
| **Orders** | Notifications about orders |
| **Shoppers** | Customers, Email log, Restock requests, Back-in-stock emails (with their sending settings) |
| **Payments** | Payment settings, Payment screenshots |
| **Administration** | Users (your staff), Audit log, Errors, Approval requests |

Tip: nothing changes on the live website until you press **Save** (or **Publish**) on the page you are editing.

---

## 4. Orders

Open **Orders**. Each order shows its number, the customer, the total and its **status**.

### What each status means

| Status | Meaning | What you do |
|---|---|---|
| Awaiting payment | The shopper started checkout but has not paid yet | Nothing. It will expire if they do not pay in time |
| Paid | Payment received | Pack the order |
| Packed | Ready to go | Hand to the courier |
| Shipped | On its way | Wait for delivery |
| Delivered | Reached the customer | Done |
| Cancelled | Cancelled | Nothing |
| Expired | Not paid in time, so the stock went back on sale | Nothing |
| Payment failed | The card or gateway payment did not go through | Nothing, the shopper can try again |
| Refunded | Money returned | Done |

Change the status in the **right-hand panel** of the order and press **Save**. Customers get emails automatically at the key steps.

### "Needs a look"
An order is flagged automatically when something about the payment or stock looks wrong. Open it and read the **reason** in the note. If you are unsure, ask the person responsible for payments before shipping.

### Confirming a payment by hand
If you set an order that was never paid to **Paid** (or a later step), the system asks you to **confirm**. Only do this when you have **checked the money really arrived** (for example in your bank or UPI app). Your name is recorded against the confirmation. Only a **Finance Manager** or a **Super Administrator** can do this.

### UPI payments (QR code)
1. The shopper pays with the QR code and sends a screenshot or reference.
2. Open **Payments → Payment screenshots** (or the order itself) and look at the proof.
3. Check the amount and reference in your bank or UPI app.
4. If it matches, set the order to **Paid**. If not, leave it and contact the shopper.

---

## 5. Products

**Collections → Products → Create new**

Fill in:
- **Title** and **price**.
- **Photos**: add at least one. The first photo is the card picture shoppers see in lists. Use large, sharp photos. With more than one, the product page shows them as a carousel (swipe or arrows) with small thumbnails underneath, in the order you added them.
- **Stock**: how many you have. At zero the product shows as sold out, and shoppers can ask to be emailed when it returns (see **Back-in-stock requests** below).
- **Colour variants** (optional): add one row per colour, each with its own photos and stock. Shoppers see a round swatch for each colour.
- **Description** and **Details** (fabric, dupatta, bottom, care, and so on).
- **Collections** (right-hand side): choose every collection it belongs to. A product can be in several.

Then use the buttons at the top of the page (see **Drafts, publishing and version history** in section 7):
- **Save draft**: keeps your work. A brand-new product stays hidden from the shop. On a product that is already live, shoppers keep seeing the live version while you edit.
- **Publish**: makes your changes live.
- **Unpublish**: takes the product off the shop without deleting it.

The **Status** box on the right just shows which of these applies. You do not set it by hand.

> Nothing is ever really deleted. Hide things (Draft or Archived) instead.

### Back-in-stock requests

A sold-out piece shows a **Sold out** badge in lists. On its product page (for the sold-out colour, if it has colours) shoppers can leave their email address. Only Super Administrators and Store Managers see these requests.

When you put stock back:
1. Within a minute or so a draft appears in **Shoppers → Back-in-stock emails**, and you get a notification. There is one draft for each product and colour that someone is waiting for.
2. Open the draft and check the subject and message. Keep `{productLink}` in the message; `{item}` becomes the product name. **Save** any change.
3. Press **Send to … shopper(s)**. Each person gets a separate email, once. If the piece has sold out again, nothing is sent and they stay on the list.

- **Send by itself (optional):** **Shoppers → Back-in-stock emails**, in **Sending settings** above the list, tick *Send back-in-stock emails automatically* and press **Save settings**. You are still notified first, and the email leaves after the wait you set (30 minutes to start with). Tick **Do not send this one automatically** on a draft to hold it.
- **Removing someone:** delete their row in **Shoppers → Restock requests**.
- **Wording:** the starting email text is under **Content → Email settings** (*Back in stock*). The words on the form are under **Content → Site settings → Back-in-stock form**.
- Drafts and emails need the background scheduler to be running. Ask your developer if no draft appears.

---

## 6. Collections

**Collections → Collections** (for example "Collection One").

Each collection has a name, a short description, a cover picture and a status. Like products, it uses **Save draft** and **Publish** at the top of the page. The Status box on the right shows:
- **Draft**: hidden from the shop.
- **Published**: live.
- **Archived**: retired and hidden. Choose it in the Status box to retire a collection. To bring it back, choose **Draft** and then press **Publish**.

A collection only appears in the shop when it is **Published** and has at least one published product.

### Choosing and ordering collections on the home page

Go to **Content → Home page → Collections** tab.

- Every collection is listed there, and **new collections appear automatically**.
- **Drag the rows** to change the order shoppers see (top = first).
- Tick **Show** to put a collection on the home page.
- **Products** sets how many items of that collection show on the home page.
- These changes **save immediately**. You will see "Saved." under the list.
- Draft and archived collections stay hidden even if ticked.
- **These changes go live straight away.** If a collection has an unpublished draft waiting, publish or discard that draft first, otherwise it can be pushed out of sight (it stays in the version history).

Important: **If at least one collection is switched on, the home page shows collections.** The separate **Products section** tab is then not used. If you switch every collection off, the home page goes back to the plain "The Pieces" product grid.

---

## 7. The home page and site text

**Content → Home page** has tabs:

- **Hero**: the big picture, heading, short text and button at the top.
- **Products section**: the plain product grid ("The Pieces"). Only used when **no** collection is switched on in the Collections tab. You can pick specific products and their order, or leave it empty to show the newest.
- **Collections**: see section 6.
- **SEO**: how the home page looks on Google and when shared (section 8).
- **Email sign-up**: the box where visitors leave their email. You can change the wording or hide it.

**Content → Site settings** controls the brand name, logo, menu links, footer, colours and all the small pieces of text across the shop (button labels, messages, and so on).

**Site icon (the small picture in the browser tab):** in **Site settings**, on the first tab next to the logo, upload one **square** picture (at least 512 × 512 pixels; PNG, SVG or JPG). The site makes every size it needs for browser tabs, bookmarks and the phone home screen. Press **Publish** and give browsers a little time to refresh, because they remember old icons for a while. With no icon uploaded, the site shows none.

**Content → Account and order tracking** controls the wording on the customer account, order tracking and thank-you pages.

### Drafts, publishing and version history

Products, collections, the **Home page** and **Site settings** have **Save draft**, **Publish** and a **Versions** tab.

- **Save draft** stores your work without changing the live site. Shoppers keep seeing the last published version. You can close the page and come back later.
- **Publish** makes the draft live.
- **Unpublish** takes a product or collection off the shop.
- **Versions** (tab at the top of the page) lists earlier versions with date and author. Open one to compare, and use **Restore** to bring it back. The system keeps the most recent 25 versions of each item.

Good to know:
- A product that was **never published** is hidden from the shop until you press **Publish**.
- **Stock is always the live number.** While a draft waits, sales keep reducing stock. When you publish, stock follows the live count unless you deliberately changed it in the draft. Sales never create versions.
- Restoring an old version of a product also restores its old stock number. After a restore, check the stock.

### Previewing a draft before publishing

The **Preview** buttons in the admin open the page in a panel beside the form. Click **Save draft** and the panel reloads with your changes. Only signed-in staff see drafts; shoppers keep seeing the published version.

- Drag the panel's left edge to change its width. The icon at the top of the panel opens the page in a new tab.
- A "Draft preview" notice appears at the top, then shrinks to a thin bar. Links you follow inside the preview may show the published page.
- The home, shop and collection lists in a preview include **all** unpublished drafts, not only the one you are editing.
- Typing that you have not saved does not appear.
- A product or collection needs to be saved once (then reload the page) before it can be previewed.
- **Account and order tracking** has no drafts: **Save** publishes immediately.

Always check the live site after publishing a big change. Open it in a private window to see what shoppers see.

---

## 8. SEO: Google and link sharing

SEO decides what people see when your page shows up on Google, and when someone shares a link on WhatsApp, Facebook or Instagram.

Each product, each collection and the home page have an **SEO and sharing** section. Site settings holds the Shop page, the Collections list page and a default picture.

| Field | What it is | Tip |
|---|---|---|
| **Meta title** | The blue headline on Google | 50 to 60 characters |
| **Meta description** | The text under it | 120 to 160 characters, say what is special |
| **Meta image** | A picture search engines can use | Optional |
| **Sharing title** | Headline when the link is shared | Leave empty to reuse the meta title |
| **Sharing description** | Text when the link is shared | Leave empty to reuse the meta description |
| **Sharing image** | The picture shown when shared | Best size 1200 × 630 pixels |

In **Site settings → SEO** you can also set:

- **Default sharing image**: used when a page has no picture of its own. Use **1200 × 630 pixels** so it is not cropped.
- **X / Twitter handle** (optional): your handle without the @, for example `satsuki_co`. It credits your account when links are shared on X. Leave it empty if you have no account.

Changes you publish show on the site straight away (the site keeps a short-lived copy of some pages, and it is refreshed whenever you save). If a change does not appear after a minute or so, tell your developer.

### Sharing previews

Products, collections, the **Home page** and **Site settings → SEO** show a **Sharing preview** card (in the right-hand sidebar on products, collections and the home page, where clicking it takes you to the SEO fields): how the link will look when shared. It updates as you type, before you save. Each app crops and trims a little differently. In **Site settings → Brand** there is also a preview of the logo, site icon and brand name.

Each card uses the first value that is filled in, from left to right:

| Page | Title | Description | Picture |
|---|---|---|---|
| Home page | Sharing title, Meta title, Site title | Sharing description, Meta description, Site description | Sharing image, Meta image, Hero image, Default sharing image |
| Shop page | Sharing title, Meta title, "Shop page title — Brand" | Sharing description, Meta description, Site description | Sharing image, Meta image, Default sharing image |
| Collections list | Sharing title, Meta title, "Collections — Brand" | Sharing description, Meta description, Site description | Sharing image, Meta image, Default sharing image |
| A product | Sharing title, Meta title, "Product title — Brand" | Sharing description, Meta description, Site description | Sharing image, Meta image, first main photo, Default sharing image |
| A collection | Sharing title, Meta title, "Collection title — Brand" | Sharing description, Meta description, Short description | Sharing image, Meta image, Cover image, Default sharing image |

- A product with photos only on its colours, and none in its main photos, uses the default sharing image.
- A collection with no Short description gets no description of its own.
- Account and order pages are private and hidden from search engines. A shared link to them shows the site-wide card.

**You do not have to fill these in.** Empty fields fall back as shown above. Fill them in for your most important pages first: the home page, your main collection and your best sellers.

Google can take days or weeks to show a change.

---

## 9. Emails

The shop sends emails automatically: order confirmations, status updates, account invitations and password resets. Back-in-stock emails are covered in section 5.

- **Content → Email settings**: choose how emails are sent and the sender name. Use the **test** button to send yourself a test email.
- **Shoppers → Email log**: shows what was sent and whether it worked.
- If email is not set up, messages are **held and retried** for up to 7 days, so nothing is lost, but customers will not get them until it is fixed.

If customers say they are not getting emails: send a test, check the Email log, and tell your developer if it fails.

---

## 10. Payments

**Payments → Payment settings** (administrators only).

- **Accept payments (master switch)**: turns **all** checkout on or off. When off, nobody can start a new payment. Use it only for emergencies or while you are changing something important. Your saved settings are kept.
- **Methods order**: **drag the rows** to change the order shoppers see at checkout (top = first). Each method appears once.
- Each method (Direct UPI QR, Stripe) has an **Enabled** switch and a **Show at checkout** switch. A method must be both enabled and shown to be offered.
- **Stripe test or live**: in **test** mode no real money moves. Only switch to **live** when your developer has confirmed everything is ready. You will be asked to type `GO LIVE` to confirm.
- Passwords and keys you enter are stored securely and **never shown again**. To replace one, enter the new value. To keep one, leave the box empty.

---

## 11. Your team, roles and permissions

### Who can see and do what

Every team member has **one role**. A role is a fixed set of things that person may do. Menus and buttons they are not allowed to use are hidden or refused.

| | Super Administrator | Store Manager | Finance Manager | Order Manager | Content Manager |
|---|:-:|:-:|:-:|:-:|:-:|
| **Products**: view | ✔ | ✔ | | ✔ | ✔ |
| Create drafts, edit descriptions and photos | ✔ | ✔ | | | ✔ |
| Publish changes to live products | ✔ | ✔ | | | ✔ (descriptions and photos only) |
| Publish a **new** product, change price | ✔ | ✔ | | | |
| Archive or unpublish a product | ✔ | ✔ | | | |
| Manage collections and categories | ✔ | ✔ | | | ✔ |
| **Stock**: view | ✔ | ✔ | | ✔ | ✔ |
| Adjust stock | ✔ | ✔ | | | |
| **Orders**: view | ✔ | ✔ | ✔ | ✔ | |
| Pack and dispatch paid orders | ✔ | ✔ | | ✔ | |
| Cancel an unpaid order | ✔ | ✔ | | ✔ | |
| Request cancelling a **paid** order | ✔ | ✔ | | ✔ | |
| Review a paid cancellation (money side) | ✔ | | ✔ | | |
| **Customers**: view details and order history | ✔ | ✔ | ✔ | ✔ | |
| Resend a customer's account setup link | ✔ | ✔ | | | |
| Edit customer accounts | ✔ | | | | |
| Manage newsletter subscribers | ✔ | ✔ | | | |
| Back-in-stock requests and emails | ✔ | ✔ | | | |
| **Payments**: view payment records | ✔ | ✔ | ✔ | | |
| **Confirm a manual (UPI) payment** | ✔ | | ✔ | | |
| Payment settings (gateways, switches, keys) | ✔ | | | | |
| **Website**: edit home page, site text and SEO | ✔ | ✔ | | | ✔ |
| Change colours and overall appearance | ✔ | ✔ | | | |
| Upload and manage pictures | ✔ | ✔ | | | ✔ |
| Edit email wording | ✔ | ✔ | | | ✔ |
| Email delivery settings, email log | ✔ | | | | |
| **Team**: view, invite, change roles, deactivate | ✔ | | | | |
| Change what each role can do | ✔ | | | | |
| Read the full Audit log | ✔ | | | | |

Everyone can edit their own name, phone, photo and password, and see their own permissions (**My Permissions**) and the history of their own work.

Good to know:
- **Only a Finance Manager or a Super Administrator can confirm a manual payment.** A Store Manager or Order Manager cannot mark an unpaid order as Paid.
- A shipment can never go out for an **unpaid** order, whatever the role.
- This table shows the standard setup. A Super Administrator can adjust the four non-admin roles (see below), so ask them if you see something different.

### Adding and removing people

**Administration → Users** (Super Administrator only).

1. Press the **invite** button, enter the person's email and choose a role.
2. They receive a one-time link (valid 24 hours) and choose their own password. If it expires, open their page and use **Resend invitation**.
3. To change someone's role or to remove their access, open their page. Asking for a **reason** is normal: it is recorded in the Audit log.
4. **Deactivate** an account the same day the person leaves. Their open sessions stop working.

Rules the system enforces for you:
- There must **always be at least one active Super Administrator**.
- Keep **two** people who can sign in as Super Administrator, so you are never locked out.
- A protected **emergency Super Administrator** account can always get back in. It has no extra powers, and every use alerts the other Super Administrators. Keep its login safe and use it only in a real emergency.

### Changing what a role can do (Super Administrator only)

Open the **Roles** screen in the admin (your address followed by `/admin/roles`). Choose a role and follow these steps:

1. **Tick or untick** permissions. Some depend on others: removing "View orders" also removes everything that needs it, and adding one adds what it needs.
2. Some boxes are **greyed out (locked)**. Either every staff member always has them, or they do not change anything yet. A role also can never be given more than its ceiling, for example only a Super Administrator can ever manage staff.
3. Press **Save draft**. A draft is **not live**: nobody's access changes yet. You can **Discard draft** and start again.
4. Press **Publish**. A review screen shows what will be **added** and **removed**, and marks sensitive ones (orders, payments, customers, stock). Type a **reason** (at least a few words) and confirm.
5. Staff in that role may need to sign in again for the change to apply.

Mistake? The **History** list at the bottom shows every published version, who published it and why. Use **Restore** on an earlier version, or **Reset to default** to go back to the standard setup. Every change is recorded in the Audit log.

### Approvals: a second pair of eyes

Some sensitive changes need **another Super Administrator to approve** them. Today this applies to **changing a staff member's email address**.

- **If you asked for the change:** it shows as "Waiting for review". You can **Withdraw request** while it waits. After it is approved, the new address receives a confirmation link that must be opened to finish.
- **If you are asked to review:** open **My Approvals**. Read the reason and press **Approve**, or **Reject** with a short note explaining why.
- Requests that nobody answers **expire** automatically.

Approvals protect your accounts from a mistake or a stolen login: a single person cannot quietly redirect someone's account to a new email.

---

## 12. When something goes wrong

| What you see | What it likely means | What to do |
|---|---|---|
| The site is slow the first time you open it | The hosting plan puts the site to sleep when quiet | Wait a few seconds. Mention it to your developer if it bothers customers |
| Customers say they cannot pay | Payments may be switched off, or the gateway has a problem | Check **Payment settings**: is the master switch on, and the method enabled and shown? |
| Unpaid orders never expire, or emails are not retried | The background timer is not running | Tell your developer ("the scheduler is not running") |
| The site shows a limited "read-only" version | The database is temporarily unreachable | Do not make changes. Tell your developer straight away |
| An order is marked **Needs a look** | Payment or stock looks wrong | Open it, read the note, ask before shipping |
| You cannot sign in | Wrong password, or the account was deactivated | Use **Forgot password**, or ask a Super Administrator |
| Everyone is locked out | Rare | Use the emergency Super Administrator account |
| A page looks broken after your edit | A bad value in a text or colour field | Go back to that field, put the previous value back, save |

When you tell your developer about a problem, include:
- what you were doing,
- the page address,
- the **time** it happened,
- a screenshot if you can.

**Administration → Errors** lists problems the site recorded. You do not need to read it, but your developer will find it useful.

---

## 13. Good habits

- **Save before you leave a page.** Unsaved changes are lost.
- **Save draft** while you are working on a product, collection or page, and **Publish** when it is ready. Check the Versions tab if you need to undo a change.
- **Check amounts yourself** before confirming a UPI payment by hand.
- **Keep your stock numbers accurate.** The shop uses them to show "Sold out" and "Only a few left".
- **Do not share accounts.** Every action is recorded against the person who did it (see **Audit log**).
- **Ask before changing payment settings** or switching Stripe to live.
- **Never share passwords or keys** by email or chat.

---

## 14. Words you may hear

- **Collection**: a group of products, such as "Collection One".
- **Variant**: a colour version of one product.
- **Draft / Published / Archived**: hidden while you work / live / hidden and kept.
- **Meta / SEO**: how the page looks on Google.
- **Open Graph (sharing)**: how the page looks when its link is shared.
- **Master switch**: the one control that turns all payments on or off.
- **Scheduler**: the background timer that expires unpaid orders and retries emails.
- **Role**: the set of things a team member is allowed to do.
