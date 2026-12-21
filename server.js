const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

// In-memory store for contact form submissions (replaces PHP mail())
const contactSubmissions = [];

app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// Prevent exposing server/config files as static assets (allow /.well-known/assetlinks.json)
app.use((req, res, next) => {
  const blocked = ['/server.js', '/package.json', '/package-lock.json', '/metadata.json'];
  if (
    blocked.includes(req.path) ||
    (req.path.startsWith('/.') && req.path !== '/.well-known/assetlinks.json')
  ) {
    return res.status(404).send('Not found');
  }
  next();
});

app.get('/.well-known/assetlinks.json', (req, res) => {
  res.type('application/json');
  res.sendFile(path.join(__dirname, '.well-known', 'assetlinks.json'));
});

// Clean page routes
app.get('/guide', (req, res) => {
  res.sendFile(path.join(__dirname, 'guide.html'));
});

app.get('/faq', (req, res) => {
  res.sendFile(path.join(__dirname, 'faq.html'));
});

app.get('/privacy', (req, res) => {
  res.sendFile(path.join(__dirname, 'privacy.html'));
});

app.get('/contact', (req, res) => {
  res.sendFile(path.join(__dirname, 'contact.html'));
});

app.get('/support', (req, res) => {
  res.sendFile(path.join(__dirname, 'support.html'));
});

// Migrated from contact_form.php
app.post('/contact_form.php', (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
  const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';

  if (!email || !message) {
    return res
      .status(400)
      .send('Please provide both an email and a message. <a href="/contact">Go back</a>');
  }

  contactSubmissions.push({
    email,
    message,
    submittedAt: new Date().toISOString(),
  });

  res.status(200).send('Message sent successfully! <a href="/">Back to WatsapGO</a>');
});

app.use(express.static(path.join(__dirname, 'public'), { dotfiles: 'ignore' }));
app.use(express.static(__dirname, { dotfiles: 'ignore' }));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`WatsapGO server running at http://${HOST}:${PORT}`);
});
