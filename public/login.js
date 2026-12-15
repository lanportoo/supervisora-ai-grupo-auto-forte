const $ = (id) => document.getElementById(id)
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
          ? 'Usuário ou senha incorretos.'
          : 'Não foi possível entrar. Tente novamente.'
  } catch {
    $('error').textContent = 'Não foi possível conectar. Confira sua conexão.'
  }
  $('enter').disabled = false
}
