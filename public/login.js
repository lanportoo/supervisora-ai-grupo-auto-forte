const $ = (id) => document.getElementById(id)
const shortcut = /^#acesso=([A-Za-z0-9_-]{43})$/.exec(location.hash)?.[1]
if (shortcut) {
  history.replaceState(null, '', '/')
  $('username').value = 'alan'
  $('username').readOnly = true
  $('password').autocomplete = 'one-time-code'
  $('password').inputMode = 'numeric'
  $('password').placeholder = 'Senha temporária'
  document.querySelector('#signin p').textContent =
    'Digite a senha temporária em até dois minutos.'
  $('password').focus()
}
$('reveal').onclick = () => {
  const show = $('password').type === 'password'
  $('password').type = show ? 'text' : 'password'
  $('reveal').setAttribute('aria-pressed', String(show))
  $('reveal').setAttribute(
    'aria-label',
    show ? 'Ocultar senha' : 'Mostrar senha',
  )
}
$('signin').onsubmit = async (e) => {
  e.preventDefault()
  if ($('enter').disabled) return
  $('enter').disabled = true
  $('error').textContent = ''
  try {
    const r = await fetch('/api/entrar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shortcut,
        login: $('username').value,
        password: $('password').value,
      }),
      signal: AbortSignal.timeout(15000),
    })
    if (r.ok) {
      $('password').value = ''
      location.replace('/')
      return
    }
    $('error').textContent =
      r.status === 429
        ? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
        : r.status === 401
          ? shortcut
            ? 'Confira a senha ou abra o atalho novamente se o prazo expirou.'
            : 'Usuário ou senha incorretos.'
          : 'Não foi possível entrar. Tente novamente.'
  } catch {
    $('error').textContent = 'Não foi possível conectar. Confira sua conexão.'
  }
  $('enter').disabled = false
}
