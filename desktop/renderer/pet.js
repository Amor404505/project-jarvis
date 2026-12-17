;(function () {
  const stage = document.getElementById('pet-stage')
  const bubble = document.getElementById('pet-bubble')
  const svg = document.getElementById('pet-svg')
  const photoWrap = document.getElementById('pet-photo-wrap')
  const photoImg = document.getElementById('pet-photo')

  let currentSkin = null
  let dragging = false
  let moved = false
  let lastX = 0
  let lastY = 0

  function applySkin(skin) {
    currentSkin = skin
    if (!skin || !svg) return
    const body = document.getElementById('dog-body')
    const earL = document.getElementById('ear-left')
    const earR = document.getElementById('ear-right')
    if (body && skin.coatColor) body.setAttribute('fill', skin.coatColor)
    if (earL && skin.earColor) earL.setAttribute('fill', skin.earColor)
    if (earR && skin.earColor) earR.setAttribute('fill', skin.earColor)
  }

  function applyReaction(reaction) {
    if (!stage || !bubble || !reaction) return
    stage.className = `pet-stage posture-${reaction.posture} ${reaction.animationClass} tail-${reaction.tailSpeed} ${reaction.earAlert ? 'ear-alert' : ''}`
    bubble.textContent = reaction.moodLabel || '自然待机'
    stage.title = `${reaction.noticeText || '小狗伙伴'} · 左键拖动/双击打开主窗 · 右键菜单`

    const assetMap = currentSkin && currentSkin.assets ? currentSkin.assets : null
    const customImg = assetMap && assetMap[reaction.posture]
    if (customImg && photoWrap && photoImg && svg) {
      photoImg.src = customImg
      photoWrap.classList.remove('hidden')
      svg.style.display = 'none'
    } else if (photoWrap && svg) {
      photoWrap.classList.add('hidden')
      svg.style.display = 'block'
    }
  }

  stage?.addEventListener('mouseenter', () => {
    window.jarvisPetBridge?.setIgnoreMouse(false)
  })

  stage?.addEventListener('mousedown', (ev) => {
    if (ev.button !== 0) return
    dragging = true
    moved = false
    lastX = ev.screenX
    lastY = ev.screenY
  })

  window.addEventListener('mousemove', (ev) => {
    if (!dragging) return
    const dx = ev.screenX - lastX
    const dy = ev.screenY - lastY
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      moved = true
      lastX = ev.screenX
      lastY = ev.screenY
      window.jarvisPetBridge?.moveBy(dx, dy)
    }
  })

  window.addEventListener('mouseup', () => {
    if (!dragging) return
    dragging = false
    if (!moved) {
      window.jarvisPetBridge?.cyclePosture()
    }
  })

  stage?.addEventListener('dblclick', () => {
    window.jarvisPetBridge?.openMain()
  })

  stage?.addEventListener('contextmenu', (ev) => {
    ev.preventDefault()
    window.jarvisPetBridge?.openMenu()
  })

  window.jarvisPetBridge?.onSkin((skin) => applySkin(skin))
  window.jarvisPetBridge?.onReaction((reaction) => applyReaction(reaction))
})()
