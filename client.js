window.__ModuleLoader__.load({
  id: '@local/dsh-inkboard',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const NS = 'inkboard'
    const KIND = 'inkboard.whiteboard'
    const TAB_ID = '@local/dsh-inkboard/whiteboard'
    const PANEL_ID = 'inkboard'
    const API = '/api/inkboard/state'
    const IMAGE_API = '/api/inkboard/image'
    const IMAGE_MIME = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
    const MAX_CARD_IMAGES = 6
    const MAX_IMAGE_BYTES = 4 * 1024 * 1024
    const CARD_TYPES = ['', 'question', 'thinking', 'model', 'person', 'concept', 'persuasion']
    const QUESTION_LEVELS = ['', 'basic', 'specific']
    const QUESTION_KINDS = ['', 'what', 'why', 'how', 'whether']
    const MODEL_LEVELS = ['', 'experience', 'method', 'principle', 'philosophy']
    const FACETS = ['', 'feel', 'reason']
    const RELS = ['', 'belongs', 'similar', 'answers', 'placed', 'proposes', 'supports', 'mentions']
    const FIGURE_SLOTS = {
      'matrix-2': ['q1', 'q2', 'q3', 'q4'],
      'pyramid-3': ['l1', 'l2', 'l3'],
      'pyramid-4': ['l1', 'l2', 'l3', 'l4'],
      triangle: ['a', 'b', 'c'],
      mindmap: ['root', 'b1', 'b2', 'b3', 'b4'],
    }
    const FIGURE_SIZE = {
      'matrix-2': { w: 640, h: 480 },
      'pyramid-3': { w: 520, h: 460 },
      'pyramid-4': { w: 560, h: 520 },
      triangle: { w: 480, h: 420 },
      mindmap: { w: 760, h: 420 },
    }
    const HEPTA_API = '/api/inkboard/heptabase'
    const EXPORT_API = '/api/inkboard/export'
    const INTAKE_API = '/api/inkboard/intake'
    const SOURCES_API = '/api/inkboard/sources'
    const WEREAD_API = '/api/inkboard/sources/weread'
    const GETNOTE_API = '/api/inkboard/sources/getnote'
    const GITHUB_API = '/api/inkboard/sources/github'
    const OBSIDIAN_API = '/api/inkboard/obsidian'
    const SPEECH_API = '/api/inkboard/speech'
    const ASSISTANT_API = '/api/inkboard/assistant'
    const STORE_KEY = 'dsh.inkboard.doc.v1'
    const NOTE_W = 210
    const NOTE_H = 110
    const BOX_W = 380
    const BOX_H = 320
    // 卡片和盒子都可以拖角缩放；下面是各自的上下限。
    const SIZE_LIMITS = {
      note: { minW: 120, minH: 64, maxW: 900, maxH: 1000 },
      board: { minW: 220, minH: 160, maxW: 1680, maxH: 1400 },
      shape: { minW: 28, minH: 28, maxW: 1600, maxH: 1600 },
    }
    const SHAPES = ['rect', 'square', 'ellipse', 'triangle']
    const SHAPE_SIZE = {
      rect: { w: 180, h: 110 },
      square: { w: 120, h: 120 },
      ellipse: { w: 140, h: 140 },
      triangle: { w: 140, h: 122 },
    }
    const COLORS = ['white', 'yellow', 'orange', 'green', 'blue', 'purple', 'pink', 'gray']
    // 盒子默认是暖灰；白色盒子统一按灰色渲染，所以盒子调色盘不带白色。
    const BOX_COLORS = ['gray', 'yellow', 'orange', 'green', 'blue', 'purple', 'pink']
    function sizeLimits(kind) {
      return kind === 'board' ? SIZE_LIMITS.board : kind === 'shape' ? SIZE_LIMITS.shape : SIZE_LIMITS.note
    }
    function clampSize(kind, w, h) {
      const limits = sizeLimits(kind)
      return {
        w: Math.min(limits.maxW, Math.max(limits.minW, w)),
        h: Math.min(limits.maxH, Math.max(limits.minH, h)),
      }
    }
    // 卡片拉高后正文多显示几行，而不是固定四行。
    function cardBodyLines(card) {
      const h = cardSize(card).h
      return Math.max(2, Math.min(40, Math.floor((h - 58) / 18)))
    }
    function shapeOf(card) {
      return SHAPES.includes(card.shape) ? card.shape : 'rect'
    }
    const SNAP_PX = 8
    function strokeAtPoint(strokes, point, reach) {
      return strokes.find((stroke) => {
        const points = Array.isArray(stroke.points) ? stroke.points : []
        if (points.length < 2) return false
        if (stroke.tool === 'line' || stroke.tool === 'arrow') {
          const [a, b] = [points[0], points[points.length - 1]]
          const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
          const along = ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / (length * length)
          const clamped = Math.max(0, Math.min(1, along))
          return Math.hypot(point.x - (a.x + clamped * (b.x - a.x)), point.y - (a.y + clamped * (b.y - a.y))) <= reach
        }
        return points.some((item) => Math.hypot(item.x - point.x, item.y - point.y) <= reach)
      })
    }
    function snapDrag(card, x, y, others, zoom) {
      const reach = SNAP_PX / (Number.isFinite(zoom) && zoom > 0 ? zoom : 1)
      const size = cardSize(card)
      const guides = []
      let nextX = x
      let nextY = y
      let bestX = reach + 1
      let bestY = reach + 1
      const xs = [x, x + size.w / 2, x + size.w]
      const ys = [y, y + size.h / 2, y + size.h]
      for (const other of others) {
        if (other.id === card.id || other.kind === 'shape') continue
        const box = cardSize(other)
        const targetsX = [other.x, other.x + box.w / 2, other.x + box.w]
        const targetsY = [other.y, other.y + box.h / 2, other.y + box.h]
        for (const value of xs) {
          for (const target of targetsX) {
            const delta = Math.abs(value - target)
            if (delta > reach || delta >= bestX) continue
            bestX = delta
            nextX = x + (target - value)
            guides[0] = { axis: 'x', at: target }
          }
        }
        for (const value of ys) {
          for (const target of targetsY) {
            const delta = Math.abs(value - target)
            if (delta > reach || delta >= bestY) continue
            bestY = delta
            nextY = y + (target - value)
            guides[1] = { axis: 'y', at: target }
          }
        }
      }
      return {
        x: Math.round(nextX),
        y: Math.round(nextY),
        guides: guides.filter(Boolean),
      }
    }
    function imageFrameHeight(width, image) {
      const ratio = image.w > 0 && image.h > 0 ? image.h / image.w : 3 / 4
      return Math.max(1, Math.round(width * ratio))
    }
    /** 贴了图的卡片高度跟着图片比例走，不再把图框拉高后露出上下空边。 */
    function fittedNoteHeight(card) {
      const images = Array.isArray(card.images) ? card.images : []
      if (card.kind === 'board' || card.kind === 'shape' || images.length === 0) return null
      const size = cardSize(card)
      const inner = Math.max(40, size.w - 26)
      let imagesHeight = 0
      for (const image of images) imagesHeight += imageFrameHeight(inner, image)
      imagesHeight += Math.max(0, images.length - 1) * 6
      const chrome = 21 + 22 + (card.source && card.source.loc ? 20 : 0) + (card.body ? 52 : 0) + (card.type ? 18 : 0) + 8
      return clampSize(card.kind, size.w, chrome + imagesHeight).h
    }
    function cardBox(card) {
      const size = cardSize(card)
      return { x: card.x, y: card.y, w: size.w, h: fittedNoteHeight(card) || size.h }
    }
    function groupDepth(groups, group) {
      let depth = 1
      let cursor = group.parentId || ''
      const seen = new Set([group.id])
      while (cursor !== '' && !seen.has(cursor) && depth < 4) {
        seen.add(cursor)
        depth += 1
        const parent = groups.find((item) => item.id === cursor)
        cursor = parent === undefined ? '' : parent.parentId || ''
      }
      return depth
    }
    function groupMembers(group, cards, groups) {
      const direct = (group.cardIds || [])
        .map((id) => cards.find((card) => card.id === id))
        .filter((card) => card !== undefined)
      const nested = groups.filter((item) => item.parentId === group.id)
      return { direct, nested }
    }
    function groupBounds(group, cards, groups, pad, seen) {
      const visiting = seen || new Set()
      if (visiting.has(group.id)) return null
      visiting.add(group.id)
      const members = (group.cardIds || [])
        .map((id) => cards.find((card) => card.id === id))
        .filter((card) => card !== undefined)
      const frames = []
      const own = groupFrame(members, 0)
      if (own !== null) frames.push(own)
      for (const child of groups.filter((item) => item.parentId === group.id)) {
        const nested = groupBounds(child, cards, groups, 28, visiting)
        if (nested !== null) frames.push(nested)
      }
      if (frames.length === 0) return null
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const frame of frames) {
        minX = Math.min(minX, frame.x)
        minY = Math.min(minY, frame.y)
        maxX = Math.max(maxX, frame.x + frame.w)
        maxY = Math.max(maxY, frame.y + frame.h)
      }
      return {
        x: minX - pad,
        y: minY - pad,
        w: maxX - minX + pad * 2,
        h: maxY - minY + pad * 2,
      }
    }
    function groupFrame(members, pad) {
      if (members.length === 0) return null
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const card of members) {
        const box = cardBox(card)
        minX = Math.min(minX, box.x)
        minY = Math.min(minY, box.y)
        maxX = Math.max(maxX, box.x + box.w)
        maxY = Math.max(maxY, box.y + box.h)
      }
      return {
        x: minX - pad,
        y: minY - pad,
        w: maxX - minX + pad * 2,
        h: maxY - minY + pad * 2,
      }
    }
    const GROUP_TONE = {
      blue: { bg: 'rgba(59,130,246,.08)', border: '#7eb6f0', pill: '#3b82f6', ink: '#fff' },
      green: { bg: 'rgba(34,160,90,.09)', border: '#7dcca0', pill: '#1f9d55', ink: '#fff' },
      orange: { bg: 'rgba(230,126,34,.09)', border: '#f0b27a', pill: '#e67e22', ink: '#fff' },
      purple: { bg: 'rgba(124,92,191,.09)', border: '#c3b0e6', pill: '#7c5cbf', ink: '#fff' },
      pink: { bg: 'rgba(214,92,122,.09)', border: '#f0b0c0', pill: '#d65c7a', ink: '#fff' },
      yellow: { bg: 'rgba(212,168,40,.12)', border: '#e3c56a', pill: '#e0b325', ink: '#3d3208' },
      gray: { bg: 'rgba(90,98,108,.08)', border: '#c5ccd3', pill: '#6b7280', ink: '#fff' },
      white: { bg: 'rgba(90,98,108,.06)', border: '#d0d5db', pill: '#6b7280', ink: '#fff' },
    }
    function questionText(card) {
      return `${card.title || ''}\n${card.body || ''}`.replace(/\s+/g, ' ').trim()
    }

    function questionKindOf(text) {
      if (/为什么|为何|为啥|何以|why\b/i.test(text)) return 'why'
      if (/怎么|如何|怎样|怎样才能|how\b/i.test(text)) return 'how'
      if (/是否|要不要|该不该|能不能|可不可以|是不是|whether\b|should\b/i.test(text)) return 'whether'
      if (/是什么|什么是|哪些|哪个|哪一种|what\b/i.test(text)) return 'what'
      return ''
    }

    function looksLikeQuestion(card) {
      const text = questionText(card)
      if (text === '' || text.length > 90) return false
      if (/[？?]\s*$/.test(text)) return true
      return /^(为什么|为何|为啥|怎么|如何|怎样|是什么|什么是|哪些|哪个|是否|要不要|该不该|能不能|可不可以|是不是)/.test(text)
    }

    function cardSize(card) {
      const preset = card.kind === 'shape' ? SHAPE_SIZE[shapeOf(card)] : null
      const fallback = card.kind === 'board' ? { w: BOX_W, h: BOX_H } : preset || { w: NOTE_W, h: NOTE_H }
      return clampSize(card.kind,
        typeof card.w === 'number' && Number.isFinite(card.w) ? card.w : fallback.w,
        typeof card.h === 'number' && Number.isFinite(card.h) ? card.h : fallback.h)
    }
    function boxTone(card) {
      if (card.kind !== 'board') return card.color
      return BOX_COLORS.includes(card.color) ? card.color : 'gray'
    }
    // 盒子被拉大/缩小时，里面的 chips 列数和可显示数量跟着变。
    function boxChipColumns(card) {
      const w = cardSize(card).w
      return Math.max(1, Math.min(6, Math.floor((w - 24) / 112)))
    }
    function boxChipLimit(card) {
      const h = cardSize(card).h
      const rows = Math.max(1, Math.min(12, Math.floor((h - 96) / 36)))
      return Math.max(1, Math.min(72, boxChipColumns(card) * rows))
    }

    const SWATCH = {
      white: '#f7f8fa',
      yellow: '#ffe89a',
      orange: '#ffd2a8',
      green: '#b9e8c9',
      blue: '#bcd7ff',
      purple: '#d7c8ff',
      pink: '#ffc9d6',
      gray: '#dfe3e8',
    }
    const BOX_SWATCH = {
      gray: '#e8e7e3',
      yellow: '#f8efc6',
      orange: '#f8e1ca',
      green: '#daefe1',
      blue: '#dde9f8',
      purple: '#e8e1f7',
      pink: '#f8dfe6',
    }
    // 新功能先记录在这里，再进入开发；日期统一用 YYYY-MM-DD。
    const CHANGELOG_KINDS = {
      feature: 'changelogKindFeature',
      experience: 'changelogKindExperience',
      fix: 'changelogKindFix',
      data: 'changelogKindData',
    }
    const APP_VERSION = '1.0.60'
    const SYS_CHANGELOG_BOARD = 'sys-changelog'
    const SYS_CHANGELOG_BOX = 'sys-changelog-box'
    const GETNOTE_MARK = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAAAXNSR0IArs4c6QAAAERlWElmTU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAAgKADAAQAAAABAAAAgAAAAABIjgR3AAARPUlEQVR4Ae1dCXgURRZ+3RkyOWbIhIQjAZcAiyx+KwtyCygKiCvLhywgcl8KIiyHeHDKIQiufAjIsoKuyw1h8UKFDSi6KnLLTcCIXCGBHGYgk2OSme59r2H4JsmcmZlOzaTq+5KZ6a6uevX+v6pevaquEsA/QdAnJsaFm6XGVkHoJIDUBkBsLoN8H8iyQRAEjX+yqV6pyLJsAUEwCiBcA5BSZRCPhsny/hKt+Gt+RkYuakP2VSOCLwkYDEkGUTR3kEX5cUynJ/618CU9/qzHGjiFMVMESdgnSdqDRuNlo8dPlotYKQLExzdMsIjmwSDBQEygLdZwrOg+k7GcaPynKw3YdI5aPwIiJGsk7ZacnCuZrp5xdM8rAjRo0CDSVGLtL0gwHVufP6AQIgfekVrVu3aXCBKAcF4WYYkuPGxHenp6kacShHka0ZCQ0NBSKi3FXmc+PlMb/7wij6f58HiV0gBhUVuQoa/FKjXQxuiPF5tMtzxJySMC1KqV0A9b+PXINurreWBYA4hRS9kKvaIi9BlFRaZUd6K6JUBsnXrjkV6rscLX84PR6U4eft8PGsBRQ5wgyL0idLq84gLTUVdJuiKAYKhdbyQmthwTiHaVCL/HpAbCsdJ2jYjWZRQXmk46k9ApAWLjE17Ams/Bd6a54Lgejhj2iIzS/4YkcNgSOCRATJ2EfoIsY7MPuuAoJ5fShQawJYCuWp3+Z3NBRZuArMcyIa5BXH3JXON7bPob8SFeGdUE7Q9lqAjyJVFb2iU3Pfe6fUHKtACJiYlRlhJxGfUd6Nmxj8e/B7sGBCEWrGJcrKHmnvz8/FJbccoQQKONfAbBX2C7GYqfVqsVJEnCP7ncn6R4M0VRDMVi28rU0mK1phYXFpy2XbjXBZB71wrmr/DGA7abofZJ4NetWwciIyMruK5FQYSS0lLIyMiAECfBuTDQdre5je/N0lmgZBCyIWTBN5eUQL26dWHlimXQtMnvKxCA/JqL3nwLdnz0cagT4AHCGis3dvXY3tM/Q1KSAUzmvaIAbULN8KPyFBYWwaOPdIYF8+dCh/btqMgVQkZmJrTr0BnjFla4F0oXyCDE3u8o6LQ9jJcvG5UOTyowd8DrD4Ya+NTk16hRA0aPGg7btmx0Cj4BPHfeArh9+3YoYe2wLIQxYU2YUwTqAsJwkUE3ZIY2lOz+Emzy4+PjYf7cOfDMgH5Kv+9QI3jx4KHDsO+b/zm7HXLXsdnXEuZYsL1iTMzvaoIgPxFKo76CgkJIatgQli19C0YMH+oSfIvFCus2bISrV6+CRnPPJAo50O0LpGCNmBP2WGbz/ZIs/DEUJnqoebNYLPB0n96wcMFcaNq0qX25HX5PS0uDnTs/h+jo6jTdgW09Yk7Ya6yCiGv4cClBkIdSHMJRDX5p6hR4edoU0Os882Kv27AJ8vJuYSsREeQa8Fp8kbDXoE3Y+u5gwOsUWHmAan1t7O/Hjx8LUyb9TTH8PJHtCjb7GzZugogIrSfRQy4OYY+dntg8mJt/qvmtWv4JVr27Alo8iD2ZF2EhjvsLCgqqTd9fUTVic1FZul3xDvNXqNaTpT+gfz/YvHGd1+Cfv3ABLf9vmC9nIAUk7DXoEjPQwDCYAtX6yKhIGDZ4ECx+cyGEh9OMp+eByPPZzi/g6pWroNfrPX8w1GLSOxux8fWCavhvNpuhdeuHYN7rs6FL54exv/cOfMLwws9p0KPnU4rjJ8T9/m4pGzQDX5rBKywqgnZt28Cqle9gk/+g28I5imAymWDt+x9Adk4OREZUO8u/gkqCYvhHLt2wMBEGDXwGktGlW1nwqfS7dqfAuvUbIUJbPS3/8gxgugUgj5XFUgq1atWCRW/Mh6FDaBKr8iEjIxO2JicDEaq6N/02LTLbApBXT5YlaFC/PixBQ89X8K3YhaSl/QLHj59QFoTYFFDdP5lsAQj84mKzMokzDT17LVp4N753BKrZXAz/XLMWsrKy0fHD+36bjpgjABl71DxPnjwBZk2fjsM0z1y6tgI5+9yWvAOOHD3m9ZDRWXqhcp0pApBjR6/Tw5LFd5r8sLAySxYrrXOy/Ldt2w43b97kBCinRWYIQM6djh07wOSJE6BXrz+jb8p/zqlVq9+DQ4cPezxHUE5HIf2zyglAFjl55nr37gUrly+DOrXpxWP/hevXr8P27TuUPLR86FdBsVU6CqAmn5ZsvTBuLHz4/hq/g0/GZMqer+DM2bPAwa+AvXKhyloAavIbN24EM6e/Bs8OHOBYOh+v5ubmwhr0+nGr37kiVScA1UoCv9n998PaNauh9UOtnEvn450taPidOnXa5ZIwH7MI+sdVnQyi/p6Mu7HPjYHxL4yFRo2SAqZAWuHbvmMXyLxxg3v9XGhZtRaAan2tWrHw+uxZMGb0CBTJf1a+o/K9vXQZXMe3fKrLQk9HOvDkWsAJQE0+Wfn1ExNx1c5y6N7tcU/k8ilOevp1+HL3fxWfPyeAa1UGdBRAXj0iwF/7Pq2s2lEDfMXy37sXzpzhlr9r6O/cDZgNYAN/Ejp25syeiR64Gp7I43OcrOxsePSxHspLnv7yJPosFMMJBKwLoHX28+bMhmHDBqsGPul50+atcOnSJWXoRyR0FKiVsCeHiC9FWq13WitH8av6GhnO/vSM2pfH7wQgS99gMCjv4nXs0N4+L1W+4zsO8OrLL6HCHPduNMX8+Ze74PLlK4pSyThtiauKuz7SBUcL/pl78FdByRt+Oz8fktGTSS+tBoIEficA1bpYJEBtP7t0PVXq1CmT3UaVsAVYsXKV4oUkeRPq1YMZ01+FqKgot8+qHcF46xbs338AUs9fwBGN/wnquJr4WEpqYumP1UC13j4QCYqLi+0vMfOd5HLWlflDyIAQwB+C8TTU0QAngDp6ZjYXTgBmoVFHME4AdfTMbC6cAMxCo45gnADq6JnZXDgBmIVGHcE4AdTRM7O5cAIwC406gnECqKNnZnPhBGAWGnUE4wRQR8/M5sIJwCw06gjGCaCOnpnNhROAWWjUEYwTQB09M5sLJwCz0KgjGCeAOnpmNhdOAGahUUcwTgB19MxsLpwAzEKjjmCcAOromdlcOAGYhUYdwTgB1NEzs7lwAjALjTqCcQKoo2dmc+EEYBYadQTjBFBHz8zmwgnALDTqCMYJoI6emc2FE4BZaNQRjBNAHT0zmwsnALPQqCMYJ4A6emY2F04AZqFRR7CAEICOfGF5h277LeJIzfSb1dPDSbZAnnDm913CaGvWjMwbsGDhIuXELwn332Mp0O5xZ8+m3lMqnVdw9NhPMHPWXIgx1ATcRa5iwO3aaPu7l3AHMtrvWM1w5vQZuHrtmnJuYiDyDchOoZJ058i3QOxr5w8laMI0INkhTeBScCYv7dE3BM8sXLVyOUSruJXcvn3fwosTJyk7npdvtfyhB0rD7y0AJUo7b2LDSl+ZDPbgk4CulEtbtNHJZSOGDVMNfNpi78N/r4f5byyCvLy8gJ51FBACMIl6JYUqwvOKe/+lFzzcUZ1dT69cuQKr31sLa9Z+oOy1SF1UIAMngAvtUu1v1qwZjB/3vCrHzR376TiMGz8BzuOuoAR8II0/W7EDMgqwJR7sn7SjKG113y3AZxzQbqApKXtg8tRpCvjh4eFO7RF/65S3AE40Siea0TmGzw7s7ySGfy5TF/PKazNg89Zk5SwlAl/NwFsAB9omI4yOmWvfri00SkpyEMM/ly5e/BVGjRmrHGcv4UgkPMD9vSOpOQEcaIWa/rp168CYUSMDdt7gl7t2w4BnB8MXuHU91XpXIxEHIvrtEu8CyqmSaj8ZYKNHj4TExIRyd33/WYrnJy15621Ys+Z95SwAtZv88iXgBCinESLAffc1UJp/f7uzc3N/g6XL3oH3EHwaYbBwoFVAPIHldBpUP8ko27F9G/R66km/yn3g4CF49bWZcPzESWxhNKpZ+e4KwW0AOw3RcIxONuvc+WG7q75/3Zq8HUaMGgNHjh1Tzk9y5nL2PSfvU+BdwF2dUdMfFibioZYjIaZmTe816eCJ27fz4Ytdu2D6jDno0v0NoiIjHcSq2kucAHf1T+P+djjs89fZhnRs/fgJk+DHAwdxfG8JqD/fFwrxLgC1R7WfxuCjRgwHnU7niz6VZ8mlO2jICNiz92vl1FRqWVgN3AhEZBSfP55m/uMP3/o0HqcjclNS9sKUaS/jFO7NKnHseEs03gWgxorNZpg9e4ZP4N/MyoLZc+Zhn78bCgsKggJ8Iku1JwAN+57s+QR06VR5yz8d+/tZc+ZCcvJ/IBxdyBpcxhUsoVoTwOb1Gzl8qHLaaWVA+2H/j8pkztmz55g8eNJdmURUgsVdpFC9Tz7/Vq1aQo/u3bwuIj277J0V0KdvfziF6/ZY8Op5WwjCnlxSRnww3tuHQyE+gfb8c6OBDrr2JhiNt2DFu6tg+Yp3FQNSq/IUrjeyuoyL2GvwXOprOBCqdgSwWf4DB3g3338aazu5dA8cOoh1R/TJcHQJjgo3CXscoEqpKuTFXBZmsvxnTffKQfPRJ5/C4GEj4NvvvsPlWmHM+PMrr1wpVZRBPFb5BILzSbL827ZtA507dfKoADRH8Obiv8OL6Nm7dOkyvkTCnkvXo4KUi0TYa8Jkab8kCPQ6BLvuqnKC+/LTZvn37dMHYmMNbpNKS/tFMfY+/vQz5YTxqp6/dyuw5xEkwl5jsWh/FsPNZ0AWW6At4PnjQRrTZvnTpI+7cOjwEZg0ZRqcOHFCGeJV1aodd3J6f1/At2CkM5ZSxP7Wrau3QRb2CHitOgS9Xg8Txo+DmjX1TotLbwp9gjV+6PBRcO7cOWWUwNIUrlPBPbyhYI2YE/bU7FutgvA11n2zh88HbTSa8Wvfvh0M6N/PaRmysrNh4aLFCvg5OTleGYlOE2XsBmFNmKNYVsUTKEZrD8om82lRENpQHxmKgZr+Jk2awLzXZzkdumWhP3/CpKmwc+fnSpMfSrXehimVCV/dPC3qtAch++5cgPHyZaMhPmErgt/GFjHUPmncHx0dhYWX4ZeLF8uYO6SUo7ha5x+r18CJkydDFnzC9E4FF7YS5vT7Xs8fH98wwQrmr/DaA3Qj1AIRICYmRnm92/Y2sK2MRID09HRcuGFFl27wTOTY5Pfy81wYaLvn5FzJpOfuEYB+xMbXGYKjwU30PRQDsf8O+GWKjUWl5WCh4NjxBDVpaF5O1mZbzDJj/8hwzSdYGdaji8t2P6Q+qaaT/59qedk/dlbpBkzhWHbCljC2z6MC0nEN4upL5hrfY/RGoWoQ2iugOnwn4uOWHZdEbWmX3PTc6/ZlrtDhFd0uytfq9OmCLD+FEdV9U9FeMv7dnxowSaIwIS8z61D5RCsQgCKYC0ypkVH6PPz6GP5xEpBSgjcUoKn3ijE7c6OjIjgkAEUsLjQdi4jWZWDz0QN/chI40h7r1wShQBZgojHnxr+cieqUAPQAkuBEpE6XJ8jQFVnESeBMi8xdRwsOoACn97Dm3/jAlXguCUAPFheYjkZG6C8gk1qhpzDOVWL8XtVr4I7BB2mCJEzMy7mxwZ1EbglACRQVmVIjYvQ7BUmmTfJaukuU3686DdBQT64hjM7LzjzgiRQeEYASKjaZbsXVMqSUSPIFQRaa4aU4ZFuFYaQnmfI4/tPAXQhwPYeQKovCtGit5u2sjIwcT3OoFIDkNraI5sEgwUBMoK3S7IToJJKnilQ7nk3nOHV3BPv6ZI2k3WJz73ojS6UIYMvAYEgyiKK5gyzKj+O1nviHi0p4UEEDpzCPFOzn90mS9qDReGdipzL5+kQAuwwFfWJiXLhZaozzzJ1wwhFnFcXm6H26D6efDMjWav0Cip2evPqKnlgL+m+NaNNfo8W7uIbvaJgs7y/Rir/mZ2TkYmI+z93/H42zs4quwEXJAAAAAElFTkSuQmCC'
    const CHANGELOG = [
      {
        when: '2026-12-05',
        version: '1.0.60',
        title: '标签、卡片库，以及从卡片拖出一行',
        state: 'done',
        kind: 'feature',
        items: [
          ['标签单独入口', '工具栏「标签」打开管理页。可以选已有标签或新建，也能分组。点一张卡片跳回白板，其他卡片淡 3 秒，点一下就消失。'],
          ['卡片库', '卡片和卡片盒分开，并标出数量。灰底白卡片，点一张跳回它所在的白板。'],
          ['卡片上拖出一行', '停在正文上，行首出现拖动手柄。拖出卡片会生成新卡片，原来那一行变成蓝色引用。'],
          ['详情按按钮打开', '卡片右上角的按钮才打开右侧详情，可以铺开或收回。详情里也能加减标签。'],
        ],
      },
      {
        when: '2026-12-05',
        version: '1.0.59',
        title: '打开白板不再空白',
        state: 'done',
        kind: 'fix',
        items: [
          ['贴图不再拖垮页面', '截图粘贴改用已经算好的画面位置，打开时不再崩。'],
        ],
      },
      {
        when: '2026-12-04',
        version: '1.0.58',
        title: '截图后直接 Command+V',
        state: 'done',
        kind: 'fix',
        items: [
          ['不用先选卡片', '没选中时，图片会落到画面中央的新卡片上。'],
          ['Mac 截图也能读到', '系统截图不走粘贴事件时，改从剪贴板把图读出来。'],
        ],
      },
      {
        when: '2026-12-04',
        version: '1.0.57',
        title: 'Chrome 摘录：当前网页收成一两张卡',
        state: 'done',
        kind: 'feature',
        items: [
          ['不拖整页', '浏览器插件只取链接、选中文字和几句要点。'],
          ['存进指定白板', '选一块知识库再存。白板正开着时，存完要刷新一次。'],
        ],
      },
      {
        when: '2026-12-03',
        version: '1.0.56',
        title: '给 Codex / Grok：复制当前白板指令',
        state: 'done',
        kind: 'feature',
        items: [
          ['工具栏一个按钮', '点「给 Codex」就把当前这块白板的指令复制到剪贴板。'],
          ['两边都能贴', '贴进 Codex 或 Grok Build 都能读。它们已经接上只读入口，新开会话后可用。'],
        ],
      },
      {
        when: '2026-11-27',
        version: '1.0.55',
        title: '演示按钮：最外层也能看见',
        state: 'done',
        kind: 'experience',
        items: [
          ['两边都能进', '最外层卡片盒和盒子里面都有「演示」，不用先进去才找。'],
          ['顶栏挤不下也不丢', '按钮不再被挤出画面。点进去仍是临时圈画，不改原文件。'],
        ],
      },
      {
        when: '2026-11-27',
        version: '1.0.54',
        title: '演示模式：荧光笔圈画，不改原文件',
        state: 'done',
        kind: 'feature',
        items: [
          ['临时图层', '演示时用荧光笔圈画、书写，只叠在当前屏幕上，不写入白板文件。'],
          ['退出就清掉', '再点一次「演示」、按 Esc，或切到别的白板，圈画全部消失。选「拖动」仍可挪卡片。'],
        ],
      },
      {
        when: '2026-11-26',
        version: '1.0.53',
        title: '盒子里右键改成新建卡片和新建卡片盒',
        state: 'done',
        kind: 'experience',
        items: [
          ['上面是新建卡片', '空白处右键第一项不再写「笔记卡片」。'],
          ['下面是新建卡片盒', '进了卡片盒再右键，第二项不再写「新建白板」。'],
        ],
      },
      {
        when: '2026-11-26',
        version: '1.0.52',
        title: '看板里有一份系统默认的更新日志',
        state: 'done',
        kind: 'feature',
        items: [
          ['单独一个盒子', '最外层自动出现「更新日志」。每次发版往里面塞一张卡片，不用再只从右侧抽屉里翻。'],
          ['缺的才补', '已经摆好的卡片和盒子不重排。刷新不会加两遍。删掉这个盒子，下次打开还会回来。'],
        ],
      },
      {
        when: '2026-11-26',
        version: '1.0.51',
        title: '工作模式在桌面版说清楚为什么拖不出去',
        state: 'done',
        kind: 'fix',
        items: [
          ['查到原因', '桌面版是 Electron 做的，它不支持系统级的小窗口接口，也拒绝插件另开窗口。以前点下去等不到结果，看起来像没反应。'],
          ['马上提示', '桌面版里点「工作模式」，直接告诉你换到浏览器里打开智慧白板。在 Chrome 里点，才会弹出能拖到另一块屏的「智慧白板」窗口。'],
          ['不再空等', '浏览器 3 秒内没给出窗口，也提示，不会一直卡住。'],
        ],
      },
      {
        when: '2026-11-26',
        version: '1.0.50',
        title: '工作模式改成可以拖走的窗口',
        state: 'done',
        kind: 'feature',
        items: [
          ['独立窗口', '点「工作模式」向系统要一个标题为「智慧白板」的窗口，可以拖到另一块屏。这边回到对话。'],
          ['收起回到原处', '窗口上的「收起」，或关掉那个窗口，白板回到原来的页面。桌面端如果拦住独立窗口，会提示，不再假装已经拖出去。'],
        ],
      },
      {
        when: '2026-11-26',
        version: '1.0.49',
        title: '工作模式，白板和对话可以一起看',
        state: 'done',
        kind: 'feature',
        items: [
          ['单独开一个窗', '点「工作模式」，白板收成可拖动的窗，主界面回到对话。拖标题栏可以挪位置，右下角可以改大小。'],
          ['收起回到原处', '点「收起」，窗关掉，白板回到原来的位置。两边看的是同一份卡片。'],
        ],
      },
      {
        when: '2026-11-26',
        version: '1.0.48',
        title: '顶栏按用途收成三组',
        state: 'done',
        kind: 'experience',
        items: [
          ['新建收在一起', '卡片、白板、卡片盒从三个按钮收成「+ 卡片」旁边的一个菜单。'],
          ['整理和连线在一起', '这两个都是改摆法，不再跟新建混在一排。导出和更新记录仍在「更多」里。'],
        ],
      },
      {
        when: '2026-11-26',
        version: '1.0.47',
        title: '出处链接一点就开',
        state: 'done',
        kind: 'feature',
        items: [
          ['打开出处', '出处里贴一个网址，旁边出现「打开」。点一下就用浏览器打开这个链接。不是网址的出处保持原样。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.46',
        title: '点过详情也能贴图',
        state: 'done',
        kind: 'fix',
        items: [
          ['图片不被输入框吃掉', '选中卡片后，焦点还停在标题或正文里，⌘V 一张图也会贴进这张卡片。文字粘贴照旧。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.45',
        title: '卡片可以拖进盒子',
        state: 'done',
        kind: 'feature',
        items: [
          ['拖进去', '把卡片或卡片盒拖到另一个盒子上松开，就放进去。不能放进自己里面。'],
          ['右键移动', '右键可以移到某个卡片盒，也可以移出来。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.44',
        title: '卡片多了也不抖',
        state: 'done',
        kind: 'experience',
        items: [
          ['滑动跟手', '左右滑动时直接挪画布，不再每动一下重画所有卡片。松手后再记下位置。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.43',
        title: '全局搜索卡片',
        state: 'done',
        kind: 'feature',
        items: [
          ['搜得到', '顶栏可以搜全部卡片的名称和正文，不限当前白板。'],
          ['放进新盒子', '勾上几张，放进一个新卡片盒。原来的卡片不动，新盒子里是引用。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.42',
        title: '按行拖出去变成卡片',
        state: 'done',
        kind: 'experience',
        items: [
          ['行首六个点', '选中一行，左边出现六个点。拖出去松开，右边出现卡片，这一行马上变成蓝色，可以点开。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.41',
        title: '同步不再拦错、总结不再带符号',
        state: 'done',
        kind: 'fix',
        items: [
          ['勾了就能拉', '只勾热门划线或公开书评时，不再被「先选书」拦住。没勾任何内容才提示先勾选。'],
          ['总结是正文', '得到笔记的总结去掉标题符号和加粗符号再放进卡片。没有同步按钮的来源不再留一条空底栏。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.39',
        title: '同步前先说清放到哪',
        state: 'done',
        kind: 'fix',
        items: [
          ['文案跟着选择走', '没选盒子时写将新建，选了已有盒子就写放进那个盒子。知识库列表上不再出现整库同步。搜完再点进知识库，笔记不会被刚才的搜索滤空。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.38',
        title: '录音先放总结',
        state: 'done',
        kind: 'experience',
        items: [
          ['不放逐字稿', '录音、会议、课堂的卡片正文用已经整理好的总结。原文还没处理，先不进来。再同步同一条，会把上次的逐字稿换成总结。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.37',
        title: '放到挪到同步旁边',
        state: 'done',
        kind: 'experience',
        items: [
          ['默认新建', '微信读书和得到大脑都一样：同步左边选盒子，默认新建，也可以选已有的。底下的关闭去掉了。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.36',
        title: '录音带上逐字稿',
        state: 'done',
        kind: 'fix',
        items: [
          ['不再只有标题', '录音、会议、课堂会去取逐字稿写进卡片。再同步同一条，会补上上次那张空卡，不另开一张。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.35',
        title: '几本书可以放进同一个盒子',
        state: 'done',
        kind: 'feature',
        items: [
          ['书还是书', '选一个卡片盒，每本书在里面再开一个子盒子。不选就还是各成一个。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.34',
        title: '笔记可以放进已有卡片盒',
        state: 'done',
        kind: 'feature',
        items: [
          ['同步前先选盒子', '选了就放进去，不重排已有的卡。没选就按知识库名新开一个。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.33',
        title: '知识库里按条选笔记',
        state: 'done',
        kind: 'experience',
        items: [
          ['点进去再勾', '不再整库拉。录音、课堂、会议会标出来，不勾就不进来。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.32',
        title: '得到大脑能连上了',
        state: 'done',
        kind: 'fix',
        items: [
          ['不再显示 [object Object]', '校验请求改了。密钥是对的，失败原因会写成一句人话。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.31',
        title: '得到大脑一框粘贴',
        state: 'done',
        kind: 'experience',
        items: [
          ['整段贴进去', '开放平台一键复制的那段，贴进一个框。Client ID 和密钥自己拆。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.30',
        title: '得到大脑要填完整密钥',
        state: 'done',
        kind: 'fix',
        items: [
          ['Key ID 不是密钥', '下面要填创建时只出现一次的 gk_live_…。详情里能复制的那串不是。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.29',
        title: '更多菜单往下拉',
        state: 'done',
        kind: 'fix',
        items: [
          ['不再被上面挡住', '点「…」从按钮往下弹出，盖在画布上。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.28',
        title: '右上角的更多能点开了',
        state: 'done',
        kind: 'fix',
        items: [
          ['菜单不再被挡住', '点「…」会在按钮上方弹出导出和更新记录。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.27',
        title: '可以从 GitHub 拉过来',
        state: 'done',
        kind: 'feature',
        items: [
          ['输入源多一个', '点 GitHub，填自己的 Token。只读，存在本机。'],
          ['按需拉', '勾选仓库再同步。一个仓库一个卡片盒，只拉 Markdown，再同步只补新的。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.25',
        title: '进去后可以换两种视图',
        state: 'done',
        kind: 'feature',
        items: [
          ['最外面选', '进去后左上角可以选白板或本体。本体不是盖在某一张白板上的。'],
          ['本体按问题树排', '同一张问题树从左往右排开。卡片盒是面，问题是点，@ 是跨面的线。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.24',
        title: '问题不再被猜出来',
        state: 'done',
        kind: 'fix',
        items: [
          ['划线不再当问题', '问题树只排你标过的问题。问号和「为什么」开头的句子不再被自动改成问题。'],
          ['@ 是跨盒子的线', '左边问题树里，被别的问题 @ 过的会写出来。点进去才到那张卡片，不会把别的盒子搬过来。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.23',
        title: '读书时可以标问题层级',
        state: 'done',
        kind: 'feature',
        items: [
          ['微信读书里写编号', '想法写成 1、1-1、1-1-1。拉过来就变成一级、二级、三级问题，并自动挂上。'],
          ['左边可以拖', '问题树里把一张拖到另一张上，就改成它的下级。粗结构先标，回来再调。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.22',
        title: '问题之间可以拖线挂上',
        state: 'done',
        kind: 'feature',
        items: [
          ['拖过去就挂上', '从一张问题拖到另一张问题，线旁边写「挂在」。起点是下级，终点是上级。'],
          ['问题树认这条线', '再点问题树，下级排到上级右边。不用离开这一页去选下拉框。'],
        ],
      },
      {
        when: '2026-11-25',
        version: '1.0.21',
        title: '问题可以标，也可以认',
        state: 'done',
        kind: 'feature',
        items: [
          ['两路一起用', '点卡片右上角就能标成问题。句子本身像问题的，点问题树时我来认。普通划线不会被猜成问题。'],
          ['卡片上能看见', '认出来或标出来的问题，卡片上会写问题，以及是什么、为什么、怎么做，还是要不要。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.19',
        title: '整理改成右侧模式',
        state: 'done',
        kind: 'experience',
        items: [
          ['和画图一样', '点整理，右边出现规则排列、书籍目录、问题树。选中的会亮起，画布跟着换。'],
          ['可以来回切', '再点另一种就换看法。还原在侧栏下面。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.19',
        title: '整理可以换三种看法',
        state: 'done',
        kind: 'feature',
        items: [
          ['三种整理', '规整排列、按目录、按问题树。点一次就换一种看法，不改卡片内容。'],
          ['可以还原', '第一次整理前的摆法留着。整理菜单里点还原，就回到那一版。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.18',
        title: '详情不再重影',
        state: 'done',
        kind: 'fix',
        items: [
          ['两层字叠在一起', '详情里的正文和输入框不再同时显示。点空白处才进入编辑。'],
          ['卡片正文不再发虚', '去掉正文底部的渐隐，字保持清楚。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.17',
        title: '@ 能点，详情能展开',
        state: 'done',
        kind: 'experience',
        items: [
          ['@ 改成浅蓝', '卡片上和详情里的 @ 都是浅蓝色，点一下就跳到那张卡片。详情里点正文才进入编辑。'],
          ['详情可以展开', '右侧详情右上角可以展开成大面板，再点一次收回窄条。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.16',
        title: '分组可以套一层',
        state: 'done',
        kind: 'feature',
        items: [
          ['原来的小组还在', '再圈一次不会把小组吃掉。外面多一层，里面的标题和颜色都留着。'],
          ['拖外层，里面跟着走', '最多套三层。删掉外层时，里面的小组留在原地。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.14',
        title: '上面的按钮收一收',
        state: 'done',
        kind: 'experience',
        items: [
          ['比例放到右下角', '放大、缩小和百分比从顶栏移到画布右下角。保存状态也在那里，只在没保存时才显字。'],
          ['不常用的收进更多', '导出和更新记录收进右上角的更多。顶栏只留正在用的操作。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.15',
        title: '分组按钮不再错位',
        state: 'done',
        kind: 'fix',
        items: [
          ['按钮不再挤成两行', '选中后的分组按钮固定大小，贴在选区上方，不再被缩放挤扁。'],
          ['可以合并', '选中的卡片跨了两组时，按钮变成「合并分组」。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.13',
        title: '分组更好选',
        state: 'done',
        kind: 'experience',
        items: [
          ['直接框选', '在空白处拖一块就能选中多张。按住空格或中键再拖，才是移动画布。'],
          ['标题一点就改', '点分组标题就能改名。选中后，颜色点出现在色块右上角。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.12',
        title: '卡片可以分组',
        state: 'done',
        kind: 'feature',
        items: [
          ['多选再成组', '按住 Shift 框选，或按住 Shift 点几张，再点「分组」。'],
          ['标题和颜色', '色块边框上的标题可以改，右侧可以换颜色。'],
          ['一起移动', '拖色块，里面的卡片一起走。把一张拖出去就离开这组，拖进另一组就加入。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.11',
        title: '输入源换成产品标志',
        state: 'done',
        kind: 'experience',
        items: [
          ['用真标志', '微信读书、得到大脑、Obsidian 换成各自的产品标志，不再用字母色块。'],
          ['进去也能看见', '点进一个来源后，标题旁边留着同一个标志。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.10',
        title: '更新日志带版本号',
        state: 'done',
        kind: 'experience',
        items: [
          ['每条一个版本', '更新日志每条前面写 V1.0.x。当前版本显示在标题旁边。'],
          ['小改动加末位', '修一个小问题只加最后一位。同一批改动共用一个版本。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.9',
        title: '卡片直接贴图',
        state: 'done',
        kind: 'fix',
        items: [
          ['选中再贴', '点过白板并选中卡片后，⌘V 直接读剪贴板，不再被旁边的输入框抢走。'],
          ['贴上能看见', '图片按自己的比例贴满，不再上下留空边。'],
          ['贴上就看见', '粘贴后先显示剪贴板里的图，保存放到后面，不用再等。'],
          ['不再挡住颜色', '右侧小图单独一行，不再压住颜色。'],
          ['详情里也能贴', '点过卡片后，在右侧详情里 ⌘V 也能把图贴进这张卡片。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.8',
        title: '得到大脑按知识库拉',
        state: 'done',
        kind: 'feature',
        items: [
          ['先选知识库', '得到大脑不再倒最近笔记。先列出知识库，勾选后再同步。'],
          ['一个库一个盒子', '每个知识库在最外层变成自己的卡片盒。再同步只补新笔记，旧卡片不动。'],
          ['未拉取优先', '和微信读书一样，默认只看还没拉的库。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.7',
        title: '书架按未拉取分开',
        state: 'done',
        kind: 'experience',
        items: [
          ['分开看', '微信读书默认只看还没拉的书。已拉取单独一页，不再混在一起。'],
          ['只补新的', '再同步同一本书，已经在白板上的划线和想法会跳过，只补新的。'],
          ['多两个选项', '除了划线和想法，可以选热门划线、公开书评。书签只有数量，微信读书不给内容。'],
          ['上次拉取', '每本书记下上次拉进来的时间，封面下能看到。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.7',
        title: '得到大脑接进来了',
        state: 'done',
        kind: 'feature',
        items: [
          ['多一个来源', '输入源图标里多了得到大脑。点进去填开放平台的 Client ID 和 API Key。'],
          ['按需拉', '先读笔记列表，勾选要的再同步。收进最外层一个「得到大脑」盒子，重复同步不翻倍。'],
          ['只读', 'Key 只存本机。这边只拉笔记，不改得到大脑里的内容。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.6',
        title: '画完的线还能改',
        state: 'done',
        kind: 'fix',
        items: [
          ['端点可以拖', '直线和箭头画完后点一下，两端出现圆点，拖圆点就能改长短和方向。'],
          ['整条也能挪', '点中线身拖动，整条跟着走，不会只剩一个箭头头。'],
          ['残留清得掉', '箭头标记改成每条线自己的，不再共用一个。选不中的旧箭头，用橡皮点一下就能擦掉。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.6',
        title: '拖动时重新对齐',
        state: 'done',
        kind: 'fix',
        items: [
          ['对齐线回来了', '拖卡片或盒子靠近另一张的边或中线时会轻轻吸住，并画出参考线。之前拖动只改坐标，靠近了也不会对齐。'],
          ['松手才算', '拖的过程中跟着吸，松开后停在对齐的位置。按住 Alt 拖可以不吸，专门错开摆。'],
          ['不再悄悄关掉', '这类对齐属于拖动本身，不跟「整理」绑在一起，以后改整理不会再把它拿掉。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.6',
        title: '整理变成一条命令',
        state: 'done',
        kind: 'feature',
        items: [
          ['说「整理」', '语音或输入「整理」「排齐」「排一下」，当前这一层的盒子和卡片按阅读顺序排成网格。'],
          ['只动选中的', '选中多张后说「整理选中的」，或点工具栏的「整理选中」。没选中时按钮整理整层。'],
          ['可以撤销', '排齐后视图回到起点。不喜欢就在语音助手里点撤销，笔画和手绘图形不动。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.5',
        title: '输入源收成苹果风',
        state: 'done',
        kind: 'experience',
        items: [
          ['不再叠字', '搜索、筛选、说明各占一行。面板按白板宽度收缩，不再盖住左边的栏。'],
          ['封面自己说话', '书架去掉厚边框，封面带一点阴影，书名两行，下面只留一行灰色信息。'],
          ['图标页更轻', '四个来源居中排开，说明不再在页脚重复一遍。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.5',
        title: '输入源先选图标，再铺开',
        state: 'done',
        kind: 'experience',
        items: [
          ['先是四个图标', '打开输入源先看到微信读书、Obsidian、文件、其他 AI，不再叠成一条手风琴。'],
          ['点进去才变大', '点微信读书，面板铺到接近整屏，封面书架占满中间。返回回到图标。'],
          ['配置仍可收起', '连上之后配置不挡书架。没连上时，点进去就是填 Key 的那一页。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.5',
        title: '书架变封面卡片，同步按章节连线',
        state: 'done',
        kind: 'feature',
        items: [
          ['封面卡片', '输入源放大，书架改成封面卡片，不再是文字列表。已经在白板上的书标「已拉取」。'],
          ['章节从左到右', '划线按章节分列，章节名写在卡片上。想法放在对应划线右边。'],
          ['关系画出来', '想法和它所引用的划线之间画出「挂在」线。再同步会补上缺的线。'],
          ['封面留在盒子上', '同步后卡片盒首页的盒子带这本书的封面。没改过的书再同步一次，会按章节重排。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.4',
        title: '同步按钮挪到底部，同步完自动定位',
        state: 'done',
        kind: 'fix',
        items: [
          ['按钮不再埋掉', '「同步 N 本书」放到面板底部固定位置，书单再长也能点到；书单本身限高滚动。'],
          ['同步即出现', '结果直接并进当前页面（先冲掉待保存的旧快照），不再依赖重新读盘，避免刚同步就被覆盖。'],
          ['回到卡片盒首页', '同步后跳回最外层卡片盒，选中新建的盒子并居中；双击或「打开盒子」进去看卡片。'],
          ['错误看得见', '失败原因显示在连接行下面，同时以提示条弹出，不再只藏在面板底部。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.4',
        title: '输入源改成「选书 → 预览 → 同步」',
        state: 'done',
        kind: 'experience',
        items: [
          ['配置能收起来', '连上微信读书后，安装指令和 Key 折进「配置」，面板让位给书单；要换 Key 再展开。'],
          ['先说要建什么', '勾书后先给预览：会新建几个卡片盒、每本多少张卡片，再点「同步 N 本书」。'],
          ['一句话讲清映射', '每本书一个卡片盒，划线变黄卡、想法变蓝卡、想法挂在对应划线下，重复同步只补新的。'],
          ['去掉重复', '同一句「已连接」不再出现三次；底部改成当前选中几本。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.4',
        title: '问题树收起，盒子双击才进',
        state: 'done',
        kind: 'experience',
        items: [
          ['问题树默认收起', '左侧只留一条窄栏和问题数量，点开才展开；展开或收起会记住。新建问题时自动展开。'],
          ['盒子不再点两下才进', '单击只选中（右侧改色、改名、删除），双击或点「打开盒子」才进去，拖盒子也不会误进。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.4',
        title: '右键只留新建，图形走绘图',
        state: 'done',
        kind: 'experience',
        items: [
          ['右键变干净', '右键菜单只保留新建卡片盒、笔记卡片、新建白板，不再重复列一堆图形。'],
          ['图形只有一处', '矩形、正方形、圆、三角统一在绘图工具里拖出来；菜单里那个旧图形弹层已经删掉。'],
          ['画完留得住', '手绘的线和图形都存进白板，重开还在；补了一条测试盯着笔画不被存丢。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.4',
        title: '最外层建卡片盒，里面建白板',
        state: 'done',
        kind: 'fix',
        items: [
          ['名字对了', '最外层那个「+」原来写着新建白板却建出卡片盒，现在直接叫新建卡片盒，默认名「新卡片盒 N」。'],
          ['里面是白板', '进了卡片盒，按钮变成新建白板，默认名「新白板 N」，卡片仍然放在白板里。'],
          ['右键一致', '右键菜单跟着同一套：最外层建卡片盒，卡片盒里建白板。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.4',
        title: '输入源：微信读书连进来了',
        state: 'done',
        kind: 'feature',
        items: [
          ['一个入口', '工具栏「输入源」把微信读书、Obsidian、拖文件、MCP 放在一起，每个点开就是步骤。'],
          ['微信读书', '复制安装指令、填 wrk- 开头的 Key、点验证。Key 只存本机，页面只看得到掩码。'],
          ['按需拉', '读书架后勾选要的书，划线变黄卡、想法变蓝卡，想法挂在对应划线下面；重复拉只补新的。'],
          ['一本书一个盒子', '拉取时在当前白板上建一个卡片盒，书里的内容都收在里面，不会一次全铺开。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.3',
        title: '把外面的东西拉进来',
        state: 'done',
        kind: 'feature',
        items: [
          ['拖文件', '把 .md、.txt、.json 拖进白板，按标题或段落自动变成卡片，落在现有内容右边。'],
          ['不重复', '同一份内容再拖一次会跳过，不会翻倍。每张卡片记下来源文件名。'],
          ['别的入口', '命令行 inkboard import，或 MCP 的 inkboard_import，让外部工具直接写卡。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.3',
        title: '发到 Obsidian',
        state: 'done',
        kind: 'feature',
        items: [
          ['自动认库', '从 Obsidian 自己的配置里读出本机的库，不用手填路径。'],
          ['一键写入', '导出菜单里选库、填文件夹，写好目录、每块白板一个文件，勾了图片就连 assets 一起放进去。'],
          ['不越界', '只写进 Obsidian 登记过的库，文件夹名里的 ../ 会被拦回库内；同名文件重发即覆盖。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.3',
        title: '导出 Markdown，别的 AI 也能读',
        state: 'done',
        kind: 'feature',
        items: [
          ['一次导出', '工具栏「导出」：整份白板写成一篇 Markdown，或每块白板一个文件打成 zip。问题按层级缩，盒子上标着几张卡，每条关系挂在对应卡片下面。'],
          ['不丢内容', '正文换行保留，类型、颜色、来源跟在每张卡片后面；没保存的改动也会一起导出。'],
          ['带图片', '勾「带上卡片图片」，导出变成 zip：Markdown 旁边多一个 assets 文件夹，图片用相对路径引用。'],
          ['MCP', '本地 MCP 服务暴露白板列表、读板、读卡片、搜索和导出。默认只读，加 --write 才能建卡和连线。'],
          ['命令行', 'inkboard boards / board / card / search / export，加 --json 给程序用。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.2',
        title: '绘图与模型收到右侧',
        state: 'done',
        kind: 'experience',
        items: [
          ['绘图开关', '点笔形按钮后，右侧出现选择、画笔、直线、箭头和橡皮。画线可以连续画。'],
          ['拖出图形', '矩形、正方形、圆和三角按拖动的大小画出。松手后回到选择，不会再多出一个。'],
          ['模型库', '思维导图、矩阵、金字塔和三角模型也在右侧。点一下放到画布中间，再自己点它才打开详情。'],
          ['存过的模板', '存进库的模型排在最下面，图标右上角有一个点，悬停能看到名字。'],
          ['选中再删', '一笔画可以点中后删除。选中一座模型再删除，只删这一座，不会删掉库里的模板。'],
          ['框选删除', '在空白处拖出选框，框到的盒子和卡片一起选中，按删除一次清掉。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.2',
        title: '智慧白板：问题、模型、拆解',
        state: 'done',
        kind: 'feature',
        items: [
          ['问题树', '左侧列出问题。点一张问题，进入它所在的板。'],
          ['模型', '可拉出矩阵、金字塔和三角形。把已有卡片拖进格子，也能存进模板库。'],
          ['拆解', '贴一段文字先出草稿，确认后才写进卡片盒。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.2',
        title: '智慧白板，卡片可贴图',
        state: 'done',
        kind: 'feature',
        items: [
          ['名称', '入口改成智慧白板。卡片盒还是原来那一套。'],
          ['贴图', '选中卡片后可粘贴或选择图片。图贴在卡片里，放大缩小卡片时图跟着变。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.2',
        title: '基础图形',
        state: 'done',
        kind: 'feature',
        items: [
          ['图形库', '白板里可以插入矩形、正方形、圆形和三角形，出现在点击的位置。'],
          ['自由摆放', '图形和卡片一样能拖动、四角缩放、改颜色，也能互相连线。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.1',
        title: '回到上次打开的白板',
        state: 'done',
        kind: 'data',
        items: [
          ['记住位置', '重新打开白板时停在上次那一层，不再每次被送回最外层卡片盒。'],
          ['数据不被盖掉', '浏览器里另一份缓存如果不是同一套白板，不会覆盖已保存的内容。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.1',
        title: '@ 引用卡片',
        state: 'done',
        kind: 'feature',
        items: [
          ['@ 模糊搜索', '卡片里输入 @ 就搜索所有白板的卡片，带白板路径和卡片/盒子类型，输入字符即可过滤。'],
          ['双向链接', '选中后插入蓝色 @标题；同白板自动连线，跨白板写入双向引用，右侧「双向链接」可直接跳转。'],
          ['引用跳转', '点击引用会居中打开目标卡片和详情；引用盒子时回到盒子所在画布并选中它。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.1',
        title: '四边拉线',
        state: 'done',
        kind: 'experience',
        items: [
          ['四边连线', '卡片上下左右四个边中点都能拖圆点拉连线，不再只能从右边拉。'],
        ],
      },
      {
        when: '2026-11-24',
        version: '1.0.1',
        title: '卡片可缩放',
        state: 'done',
        kind: 'feature',
        items: [
          ['拖动缩放', '卡片和盒子四角都能拖动放大缩小，位置和尺寸自动保存。'],
          ['自适应内容', '卡片正文行数、盒子 chips 的列数和数量随尺寸变化；重开仍是原大小。'],
          ['尺寸信息', '右侧详情显示当前尺寸，可一键恢复默认大小。'],
        ],
      },
      {
        when: '2026-11-23',
        version: '1.0.0',
        title: '自由摆放优先',
        state: 'done',
        kind: 'experience',
        items: [
          ['去掉自动摆盘', '固定网格会覆盖手动摆位；移除工具栏按钮和语音整理，位置完全由拖动决定。'],
        ],
      },
      {
        when: '2026-11-23',
        version: '1.0.0',
        title: '视觉与详情面板',
        state: 'done',
        kind: 'experience',
        items: [
          ['卡片详情', '从底部移到右侧；单击卡片打开，双箭头收起。'],
          ['阅读体验', '文档式标题与正文排版，卡片字号、阴影和选中态更轻。'],
          ['导航', '顶栏显示主看板 / 二级 / 三级路径，祖先可直接点击跳转。'],
          ['语音助手', '本地语音识别 + 模型兜底，支持移动、连线、改色和撤销。'],
          ['更新记录', '工具栏新增右侧抽屉；已更新/待更新分 tab，导出与分享先记录不实现。'],
          ['画布底色', '改成暖灰纸面 + 细点阵；盒子用暖灰，工具栏和详情保持白底。'],
          ['盒子改名', '直接点盒子标题即可内联改名，Enter 确认、Esc 取消。'],
          ['盒子换色', '盒子也像卡片一样可选中改色；点一下选中，在右侧换颜色，再点一下进入。'],
        ],
      },
      {
        when: '2026-11-23',
        version: '1.0.0',
        title: '白板基础与导入',
        state: 'done',
        kind: 'feature',
        items: [
          ['自由画布', '外层自由盒子、嵌套盒子、拖动和层级摆放。'],
          ['卡片与连线', '卡片、颜色、曲线/直角连线、删除。'],
          ['Heptabase', '只读导入本地白板、卡片、子盒子和连线。'],
          ['视觉', '灰色盒子 + 彩色 chips；语音与导入弹窗。'],
        ],
      },
      {
        when: '计划中',
        title: '导出与分享',
        state: 'planned',
        note: '先记录，暂不实现。',
        items: [
          ['导出', 'Markdown / JSON / 静态 HTML，先做文件导出。'],
          ['分享', '只读分享链接；实时协作需要云端同步。'],
          ['腾讯 IMA', '白板 → IMA 笔记的单向发布，先导出再评估接入。'],
        ],
      },
    ]

    const EDGE_COLORS = [
      { value: '#1f2937', name: '黑' },
      { value: '#8a919c', name: '灰' },
      { value: '#3b82f6', name: '蓝' },
      { value: '#22a06b', name: '绿' },
      { value: '#f59e0b', name: '橙' },
      { value: '#ef4444', name: '红' },
      { value: '#8b5cf6', name: '紫' },
    ]
    const EDGE_DEFAULT = { color: '#8a919c', width: 2, arrow: 'end', curve: 'curved', dashed: false }
    const ROOT_TITLES = ['卡片盒', 'Card boxes', '白板盒']

    const ZH = {
      entry: '智慧白板',
      entryHint: '打开智慧白板',
      workMode: '工作模式',
      workModeHint: '开一个可以拖到另一块屏的窗口。这边回到对话，收起再回到这里。',
      workBlocked: '这个桌面端拦住了独立窗口，所以还拖不出去。',
      workFold: '收起',
      workFoldHint: '关掉这个窗，回到原来的白板',
      workDesktop: '桌面版不支持把插件拖成独立窗口（Electron 的限制，插件绕不过去）。要拖到另一块屏：在 Chrome 里打开同一个 DeepSeek Harness，进智慧白板，整个浏览器窗口就能拖过去；在那里点「工作模式」还能弹出小窗。数据是同一份，两边别同时改同一块白板。',
      entryDescription: '卡片盒与手绘白板，把想法摊开来想。',
      title: '智慧白板',
      boardName: '白板名称',
      switchBoard: '切换白板',
      newBoard: '新建白板',
      newBoardTitle: '新白板',
      deleteBoard: '删除白板',
      deleteBoardConfirm: '删除这个白板及其中所有卡片？',
      newCard: '卡片',
      newCardTitle: '新卡片',
      noteCard: '新建卡片',
      shapes: '图形',
      shapesTitle: '基础图形',
      shapeRect: '矩形',
      shapeSquare: '正方形',
      shapeEllipse: '圆形',
      shapeTriangle: '三角形',
      shapeDetails: '图形',
      shapeLabel: '图形上的字',
      shapeHint: '拖动移动，拖四角缩放；双击可写字。',
      deleteShape: '删除图形',
      deleteShapeConfirm: '删除这个图形？与它相连的线也会删除。',
      newCardPlaceholder: '写点什么… 第一行是标题',
      dragToConnect: '拖到另一张上连线。两张都是问题时，写成挂在',
      editCard: '编辑卡片',
      lineColor: '线条颜色',
      lineWidth: '线条粗细',
      lineArrow: '箭头',
      lineCurve: '弯曲/直线',
      lineDashed: '虚线',
      menuNewBoard: '新建卡片盒',
      menuNewBox: '新建卡片盒',
      galleryTitle: '卡片盒',
      galleryHint: '最外层建卡片盒；进卡片盒里建白板，再在白板里放卡片。',
      allBoxes: '所有盒子',
      newWhiteboard: '新建白板',
      newOuterBox: '新建卡片盒',
      newCardBox: '新建卡片盒',
      newMore: '还要新建',
      newBox: '子盒子',
      newBoxTitle: '新盒子',
      newWhiteboardTitle: '新白板',
      newCardBoxTitle: '新卡片盒',
      boxNamePlaceholder: '盒子名称',
      editBoxName: '点击修改盒子名',
      boxColor: '盒子颜色',
      boxClickHint: '点一下选中改颜色，再点一下进入盒子',
      moveToBox: '移动到卡片盒',
      moveOut: '移出到这里',
      dropIntoBox: '松开放进这个盒子',
      mentionLabel: '引用卡片',
      mentionEmpty: '没有匹配的卡片',
      mentionOpen: '打开引用的卡片',
      extractWord: '拖出去变成卡片',
      cardType: '卡片',
      boxType: '盒子',
      backlinks: '双向链接',
      resizeCard: '拖动缩放',
      resizeHint: '拖四角可放大缩小；拖中间移动',
      resetCardSize: '恢复默认大小',
      boxDetails: '盒子详情',
      openBox: '打开盒子',
      enterBox: '进入',
      untitledBox: '未命名盒子',
      deleteBox: '删除盒子',
      deleteBoxConfirm: '删除这个盒子，以及里面的所有卡片和子盒子？',
      cardsLabel: '张卡片',
      boxesLabel: '个盒子',
      boxEmpty: '还没有卡片',
      back: '返回上一层',
      importHeptabase: '导入',
      importTitle: '从 Heptabase 导入',
      importHint: '选择一个或多个白板；子白板会自动一起导入，变成子盒子。',
      importSearch: '搜索白板…',
      importSelectAll: '全选当前',
      importClear: '清空',
      importCancel: '取消',
      importRun: '导入选中',
      importRunning: '导入中…',
      importLoading: '正在读取 Heptabase…',
      importNone: '没有匹配的白板',
      importNoDb: '没有找到 Heptabase 的本地数据。',
      importUnavailable: 'Heptabase 数据暂时打不开，可能正在写入；稍后再试。',
      importError: '导入失败，请重试。',
      importSelectedCount: '已选 {n} 个',
      importDone: '已导入 {boards} 个白板、{cards} 张卡片',
      importCardMeta: '张卡片',
      importNestedMeta: '个子板',
      assistant: '语音助手',
      assistantTitle: '智慧白板助手',
      assistantPlaceholder: '说或输入：把「灵感」移到「项目」右边',
      assistantSend: '执行',
      assistantListening: '正在听…',
      assistantStop: '停止录音',
      assistantTranscribing: '正在识别…',
      assistantThinking: '正在理解…',
      assistantSpeechSetup: '准备本地语音（约 239MB）',
      assistantSpeechPreparing: '准备中…',
      assistantSpeechDownloading: '下载语音模型',
      assistantSpeechReady: '本地语音已就绪',
      assistantSpeechUnavailable: '语音不可用，可直接输入指令。',
      assistantModelHint: '复杂说法会使用当前模型',
      assistantExamples: '试试：整理 · 整理选中的 · 把「A」移到「B」右边',
      more: '更多',
      tidy: '整理',
      tidySelected: '整理选中',
      tidyGrid: '规则排列',
      tidyGridHint: '按整齐的行列排开',
      tidyCatalog: '书籍目录',
      tidyCatalogHint: '按章节分成一组一组',
      tidyTree: '问题树',
      tidyTreeHint: '基础问题在左，具体问题在右',
      tidyRestore: '还原摆放',
      group: '分组',
      mergeGroups: '合并分组',
      wrapGroup: '套一层',
      groupHint: '再圈一次会套在外面，原来的小组还在。拖外层，里面跟着走。',
      groupTitle: '分组标题',
      groupNamePlaceholder: '给这一组起个名字',
      groupColor: '分组颜色',
      ungroup: '解散分组',
      tidyHint: '三种整理可以来回切。第一次整理前的摆放可以还原。',
      viewBoard: '白板',
      viewOntology: '本体',
      ontology: '本体',
      ontologyHint: '最外面的另一种视图。卡片盒是面，问题按树从左往右排，@ 是跨面的线。不改卡片位置。',
      ontologyEmpty: '还没有标过的问题。点卡片右上角的问号，或在想法里写成 1、1-1。',
      ontologyClose: '回到白板',
      assistantUndo: '撤销',
      assistantSetupHint: '首次使用需要下载本地语音模型并授权麦克风，之后可离线识别。',
      assistantEmpty: '说一条指令，或直接输入。',
      assistantRecording: '录音中',
      changelog: '更新记录',
      search: '搜索',
      searchHint: '搜全部卡片的名称和正文',
      searchPlaceholder: '搜名称或正文',
      searchEmpty: '没有找到',
      searchOpen: '打开',
      searchIntoBox: '放进新卡片盒',
      searchPicked: '已选 {n}',
      exportBoard: '导出',
      exportTitle: '导出为 Markdown',
      exportSingle: '一个 Markdown 文件',
      exportSingleHint: '整份白板按层级写成一篇，问题、卡片、关系都在。',
      exportImages: '带上卡片图片',
      exportImagesHint: '图片放进 zip 的 assets 文件夹',
      exportSingleImagesHint: '打包成 zip：一篇 Markdown 加 assets 文件夹',
      exportSplit: '每块白板一个文件',
      exportSplitHint: '打包成 zip，按盒子层级分文件夹。',
      exportFailed: '导出失败了，稍后再试。',
      sources: '输入源',
      sourcesTitle: '输入源',
      sourcesHint: '先选一个来源。点进去再操作，不会全挤在一个弹窗里。',
      sourcesBack: '全部来源',
      sourcesPickOne: '选一个来源',
      sourcesCopy: '复制',
      sourcesCopied: '已复制',
      sourcesWeread: '微信读书',
      sourcesWereadOn: '已连接 {hint}',
      sourcesWereadOff: '未连接',
      sourcesGetnote: '得到大脑',
      sourcesGetnoteHint: '把开放平台一键复制的整段贴进来。Client ID 和密钥我来拆。',
      sourcesGetnotePaste: '得到大脑 API Key: …\nAPI Key: gk_live_…\nClient ID: cli_…',
      sourcesGetnoteClient: 'cli_…',
      sourcesGetnoteKey: 'gk_live_…',
      sourcesGetnoteOpen: '打开开放平台',
      sourcesGetnoteEmpty: '还没有知识库。',
      sourcesGetnoteMore: '再读一些',
      sourcesGetnoteLoad: '读取知识库',
      sourcesGetnoteSync: '同步 {n} 个知识库',
      sourcesGetnoteNotes: '{n} 条笔记',
      sourcesGetnoteBack: '全部知识库',
      sourcesGetnoteSearchNotes: '搜这个库里的笔记',
      sourcesGetnoteNoteEmpty: '这个库里还没有笔记。',
      sourcesGetnoteSyncNotes: '同步 {n} 条笔记',
      sourcesGetnotePick: '先点进一个知识库，再勾选要拉的笔记。',
      sourcesGetnoteBox: '放到',
      sourcesGetnoteNewBox: '新建',
      sourcesGithub: 'GitHub',
      sourcesGithubHint: '填一个自己的 Token，需要能读仓库。只读，勾选后再拉，不会一次倒光。',
      sourcesGithubToken: 'ghp_… 或 github_pat_…',
      sourcesGithubOpen: '打开 Token 页面',
      sourcesGithubEmpty: '还没有仓库。',
      sourcesGithubLoad: '读取仓库',
      sourcesGithubSync: '同步 {n} 个仓库',
      sourcesStep1: '① 安装 Skill',
      sourcesStep1Hint: '把这一行发给 AI 助手，或自己在终端里跑。',
      sourcesStep2: '② 获取 API Key',
      sourcesStep2Hint: '打开微信读书的 Skills 页面拿 Key，粘到下面。只存在本机，不会回传。',
      sourcesOpenPage: '打开获取页面',
      sourcesKeyPlaceholder: 'wrk-…',
      sourcesSaveKey: '保存并验证',
      sourcesChangeKey: '换一个 Key',
      sourcesClearKey: '断开',
      sourcesBooks: '读取书架',
      sourcesBooksLoading: '读取中…',
      sourcesBooksEmpty: '这本书没有可拉的笔记。',
      sourcesPull: '拉进白板',
      sourcesSync: '同步 {n} 本书',
      sourcesWereadBox: '放到',
      sourcesWereadNewBox: '新建',
      sourcesSetup: '配置',
      sourcesSetupHide: '收起配置',
      sourcesPullShape: '每本书一个卡片盒。划线按章节从左往右排成黄卡，想法放在对应划线右边，并用线连上。想法写成 1、1-1、1-1-1，拉过来就是一级、二级、三级问题。再同步会补新的；没改过的书会按章节重排。',
      sourcesPulledBadge: '已拉取',
      sourcesPreview: '将新建 {n} 个卡片盒',
      sourcesPreviewInto: '放进「{name}」',
      sourcesPreviewLine: '{cards} 张卡片',
      sourcesPreviewEmpty: '勾选要同步的书。',
      sourcesSelected: '已选 {n} 本',
      sourcesPullBusy: '拉取中…',
      sourcesPickBooks: '选要拉的书（不会全量同步）',
      sourcesPickAll: '全选',
      sourcesPickNone: '清空',
      sourcesSearchBooks: '搜书名或作者',
      sourcesInclude: '拉什么',
      sourcesHighlights: '划线',
      sourcesThoughts: '想法',
      sourcesPopular: '热门划线',
      sourcesReviews: '公开书评',
      sourcesBookmarks: '书签',
      sourcesShelfNew: '未拉取',
      sourcesShelfDone: '已拉取',
      sourcesShelfAll: '全部',
      sourcesPulledAt: '上次拉取 {when}',
      sourcesNoteAt: '笔记 {when}',
      sourcesNothingNew: '没有新的，白板没改。',
      sourcesNewOnly: '只补了 {n} 张新卡片，旧的没动。',
      sourcesNeedBook: '先选至少一本书。',
      sourcesNeedKind: '先勾选要拉的内容。',
      sourcesExport: '导出',
      sourcesPulled: '已放到 {board}：新增 {n} 张，画出 {links} 条关系。双击盒子进去，章节从左往右。',
      sourcesNoKey: '先保存 API Key。',
      sourcesBadKey: 'Key 没通过验证，检查是不是复制全了。',
      sourcesFailed: '没成功，稍后再试。',
      sourcesObsidian: 'Obsidian',
      sourcesObsidianHint: '导出菜单里的「发送到 Obsidian」会写上本机的库，按盒子层级分文件。',
      sourcesFiles: '拖文件',
      sourcesFilesHint: '把 .md、.txt、.json 拖到画布上，按标题或段落变成卡片。',
      sourcesMcp: '给其他 AI（MCP / 命令行）',
      sourcesMcpShort: '其他 AI',
      sourcesMcpHint: '别的 AI 装了这个 MCP 就能读白板。工具栏「给 Codex」会复制当前这块白板的指令。',
      handoffCodex: '给 Codex',
      handoffCodexHint: '复制当前白板的指令，贴进 Codex 或 Grok Build',
      handoffCopied: '已复制，贴进 Codex 或 Grok Build',
      handoffFailed: '没复制上，再点一次',
      intakeEmpty: '这些文件里没找到能变成卡片的内容',
      intakeFailed: '导入失败了',
      obsidianTitle: '发送到 Obsidian',
      obsidianSend: '写入这个库',
      obsidianFolder: '文件夹',
      obsidianNone: '没检测到 Obsidian 库，先打开一次 Obsidian。',
      obsidianDone: '已写入 Obsidian：{folder}（{files} 个文件）',
      obsidianFailed: '写入失败了，检查库路径。',
      exportEmpty: '白板还是空的。',
      changelogTitle: '更新记录',
      changelogSubtitle: '智慧白板的功能与时间线',
      changelogDone: '已更新',
      changelogPlanned: '待更新',
      changelogKindFeature: '新功能',
      changelogKindExperience: '体验',
      changelogKindFix: '修复',
      changelogKindData: '数据',
      changelogNote: '先记录，暂不实现。',
      changelogFooter: '智慧白板 · 全意 AI 出海 · 徐泉',
      changelogIntro: '按时间倒序，每条带版本号。小改动只加最后一位。新功能、体验、修复、数据分开记。',
      changelogPlannedIntro: '只先记录，暂不实现；等排期后再进开发。',
      changelogCollapse: '收起更新记录',
      changelogEmpty: '这里还没有记录。',
      draw: '绘图',
      drawHint: '先选画什么，再在空白处拖动。再点一次关掉。',
      drawSelect: '选择',
      drawPen: '画笔',
      drawLine: '直线',
      drawArrow: '箭头',
      drawRect: '矩形',
      drawEllipse: '圆形',
      drawEraser: '橡皮',
      present: '演示',
      presentHint: '荧光笔圈画、写字，不改白板。再点一次退出，圈画清掉。',
      presentBadge: '演示中 · 圈画不会保存',
      presentMarker: '荧光笔',
      presentPen: '写字',
      presentEraser: '橡皮',
      presentSelect: '拖动',
      presentExit: '退出演示',
      connect: '连线',
      connectActive: '连线中',
      connectPickStart: '点击一张卡片作为起点',
      connectPickEnd: '再点一张卡片完成连线',
      connectCreated: '已连接，继续选择起点',
      connectExists: '这两张卡片已经连过了',
      connectHint: '连线模式：点击起点卡片，再点终点卡片；也可以直接拖动卡片右侧圆点。Esc 退出',
      openDetails: '打开详情',
      expandDetails: '铺开详情',
      dockDetails: '收到右侧',
      tags: '标签',
      tagHint: '给卡片加标签，按标签切换卡片',
      tagFilterAll: '全部卡片',
      tagAdd: '添加标签',
      tagNew: '新建标签',
      tagNewGroup: '新建分组',
      tagManage: '管理标签',
      tagEmpty: '还没有标签。新建一个，或在卡片上直接添加。',
      tagGroupEmpty: '这个分组还没有标签',
      tagUngrouped: '未分组',
      tagRename: '改名',
      tagDelete: '删除标签',
      tagDeleteGroup: '删除分组',
      tagDeleteConfirm: '删除这个标签？卡片还在，只是不再带它。',
      tagName: '标签名',
      tagGroupName: '分组名',
      tagCards: '张卡片',
      tagNameCol: '卡片',
      tagBoardCol: '所在白板',
      library: '卡片库',
      libraryHint: '查看全部卡片，点一张跳回白板',
      libraryEmpty: '还没有卡片',
      librarySearch: '找卡片或卡片盒',
      libraryCards: '卡片',
      libraryBoxes: '卡片盒',
      tagNone: '没有带这个标签的卡片',
      cardDetails: '卡片详情',
      collapseDetails: '收起详情',
      widenDetails: '展开详情',
      narrowDetails: '收回详情',
      connectionDetails: '连线详情',
      untitled: '未命名卡片',
      untitledBoard: '未命名白板',
      cardTitle: '卡片标题',
      cardBody: '写点什么…',
      color: '颜色',
      connections: '条连接',
      close: '关闭',
      startConnect: '从这张卡片连线',
      deleteCard: '删除卡片',
      deleteCardConfirm: '删除这张卡片？与它相连的线也会删除。',
      deleteEdge: '删除连线',
      deleteStroke: '删除这笔画',
      strokeEditHint: '拖两端改长短，拖线身移动整条',
      deleteSelected: '删除选中',
      deleteSelectedConfirm: '删除选中的 {n} 项？盒子会连同里面的内容一起删除，相连的线也会去掉。',
      edgeNote: '拖动卡片时，这条线会跟着走。',
      saveSaved: '已保存',
      saveSaving: '保存中',
      saveLocal: '仅本地',
      loading: '正在加载智慧白板…',
      emptyTitle: '空白板',
      emptyHint: '双击空白处写卡片。截图后直接按 Command+V，图会落到画面上。',
      cardTypeLabel: '类型',
      typeNote: '笔记',
      typeQuestion: '问题',
      typeThinking: '思维方式',
      typeModel: '模型',
      typePerson: '人物',
      typeConcept: '概念',
      typePersuasion: '说服力',
      questionLevel: '问题层级',
      levelBasic: '基本问题',
      levelSpecific: '具体问题',
      markQuestion: '标为问题',
      unmarkQuestion: '取消问题',
      questionKind: '问题属性',
      kindWhat: '是什么',
      kindWhy: '为什么',
      kindHow: '怎么做',
      kindWhether: '要不要',
      parentQuestion: '挂在哪张问题上',
      modelLevel: '模型层次',
      levelExperience: '经验技巧',
      levelMethod: '方法流程',
      levelPrinciple: '学科原理',
      levelPhilosophy: '哲学视角',
      facet: '感性或理性',
      facetFeel: '感性',
      facetReason: '理性',
      sourceTitle: '出处',
      sourceLoc: '位置',
      sourceOpen: '打开',
      reuseTitle: '卡片盒里已经有这张',
      reuseUse: '使用已有卡',
      reuseCreate: '仍要新建',
      questionTree: '问题',
      questionLinked: '别处提到',
      questionCollapse: '收起问题',
      questionExpand: '展开问题',
      questionEmptyHint: '还没有问题。点 + 建一个。',
      noQuestions: '新建问题',
      newQuestion: '新建问题',
      modelTool: '模型',
      modelMatrix: '二维矩阵',
      modelMindmap: '思维导图',
      modelPyramid3: '三层金字塔',
      modelPyramid4: '四层金字塔',
      modelTriangle: '三角模型',
      saveModel: '存进模板库',
      deleteFigure: '删除这座模型',
      figureHint: '把已有卡片拖进格子',
      decompose: '拆解',
      decomposeHint: '贴一段文字，先出草稿，确认后才写进卡片盒',
      decomposeNeedModel: '要先配置模型，才能拆解',
      decomposeConfirm: '确认写入',
      decomposeCancel: '取消',
      decomposeEmpty: '先贴一段文字',
      relLabel: '关系',
      relNone: '普通连线',
      relBelongs: '属于',
      relSimilar: '相似',
      relAnswers: '挂在',
      relPlaced: '放在',
      relProposes: '提出',
      relSupports: '支撑',
      relMentions: '提及',
      pasteImage: '贴图',
      pasteImageHint: '粘贴或选择图片，图会留在这张卡片里',
      removeImage: '移除这张图',
      imageLimit: '一张卡片最多贴 6 张图',
      imageTooBig: '图片超过 4MB，没有贴上',
      imageFailed: '图片没有贴上，请再试一次',
      imageNeedCard: '没有选中卡片，已在画面上新建一张图卡',
      imageNone: '剪贴板里没有图片。截完图再按 Command+V',
      imageBox: '盒子不能贴图，请选一张卡片',
      zoomIn: '放大',
      zoomOut: '缩小',
      zoomReset: '重置视图',
    }

    const EN = {
      entry: 'Wisdom board',
      entryHint: 'Open the wisdom board',
      workMode: 'Work',
      workModeHint: 'Open a window you can drag to another screen. This side returns to the conversation.',
      workBlocked: 'This desktop app blocked a separate window, so it still cannot leave.',
      workFold: 'Fold',
      workFoldHint: 'Close this window and return to the board',
      workDesktop: 'The desktop app cannot pop a plugin out into its own window (an Electron limit). To use a second screen, open this DeepSeek Harness in Chrome and open the whiteboard there; that browser window can be dragged anywhere, and Work mode there opens a floating window. Same data — avoid editing one board in both places at once.',
      entryDescription: 'A card box and a hand-drawn board for thinking out loud.',
      title: 'Wisdom board',
      boardName: 'Whiteboard name',
      switchBoard: 'Switch whiteboard',
      newBoard: 'New whiteboard',
      newBoardTitle: 'Untitled board',
      deleteBoard: 'Delete whiteboard',
      deleteBoardConfirm: 'Delete this whiteboard and all of its cards?',
      newCard: 'Card',
      newCardTitle: 'New card',
      noteCard: 'New card',
      shapes: 'Shapes',
      shapesTitle: 'Basic shapes',
      shapeRect: 'Rectangle',
      shapeSquare: 'Square',
      shapeEllipse: 'Circle',
      shapeTriangle: 'Triangle',
      shapeDetails: 'Shape',
      shapeLabel: 'Label on the shape',
      shapeHint: 'Drag to move, drag a corner to resize; double-click to label.',
      deleteShape: 'Delete shape',
      deleteShapeConfirm: 'Delete this shape? Its connections will go too.',
      newCardPlaceholder: 'Type something… first line becomes the title',
      dragToConnect: 'Drag onto another card. Between questions, this hangs one under the other',
      editCard: 'Edit card',
      lineColor: 'Line color',
      lineWidth: 'Line width',
      lineArrow: 'Arrow',
      lineCurve: 'Curved or straight',
      lineDashed: 'Dashed',
      menuNewBoard: 'New card box',
      menuNewBox: 'New card box',
      galleryTitle: 'Card boxes',
      galleryHint: 'Create card boxes on the outer canvas; step inside one to add whiteboards and cards.',
      allBoxes: 'All boxes',
      newWhiteboard: 'New whiteboard',
      newOuterBox: 'New card box',
      newCardBox: 'New card box',
      newMore: 'Also create',
      newBox: 'Nested box',
      newBoxTitle: 'New box',
      newWhiteboardTitle: 'New whiteboard',
      newCardBoxTitle: 'New card box',
      boxNamePlaceholder: 'Box name',
      editBoxName: 'Click to rename box',
      boxColor: 'Box color',
      boxClickHint: 'Click once to select and recolor; click again to open',
      moveToBox: 'Move to card box',
      moveOut: 'Move out here',
      dropIntoBox: 'Drop to put it in this box',
      mentionLabel: 'Mention a card',
      mentionEmpty: 'No matching card',
      mentionOpen: 'Open the referenced card',
      extractWord: 'Drag out to make a card',
      cardType: 'Card',
      boxType: 'Box',
      backlinks: 'Linked cards',
      resizeCard: 'Drag to resize',
      resizeHint: 'Drag a corner to resize; drag the middle to move',
      resetCardSize: 'Reset size',
      boxDetails: 'Box details',
      openBox: 'Open box',
      enterBox: 'Enter',
      untitledBox: 'Untitled box',
      deleteBox: 'Delete box',
      deleteBoxConfirm: 'Delete this box, all of its cards, and every nested box inside?',
      cardsLabel: 'cards',
      boxesLabel: 'boxes',
      boxEmpty: 'No cards yet',
      back: 'Back one level',
      importHeptabase: 'Import',
      importTitle: 'Import from Heptabase',
      importHint: 'Pick one or more whiteboards; nested whiteboards come along as child boxes.',
      importSearch: 'Search whiteboards…',
      importSelectAll: 'Select shown',
      importClear: 'Clear',
      importCancel: 'Cancel',
      importRun: 'Import selected',
      importRunning: 'Importing…',
      importLoading: 'Reading Heptabase…',
      importNone: 'No matching whiteboards',
      importNoDb: 'No local Heptabase data was found.',
      importUnavailable: 'Heptabase data is temporarily unavailable, possibly while it is writing. Try again shortly.',
      importError: 'Import failed. Try again.',
      importSelectedCount: '{n} selected',
      importDone: 'Imported {boards} whiteboards and {cards} cards',
      importCardMeta: 'cards',
      importNestedMeta: 'nested',
      assistant: 'Voice assistant',
      assistantTitle: 'Wisdom board assistant',
      assistantPlaceholder: 'Say or type: move “Ideas” to the right of “Project”',
      assistantSend: 'Run',
      assistantListening: 'Listening…',
      assistantStop: 'Stop recording',
      assistantTranscribing: 'Transcribing…',
      assistantThinking: 'Understanding…',
      assistantSpeechSetup: 'Prepare local voice (about 239 MB)',
      assistantSpeechPreparing: 'Preparing…',
      assistantSpeechDownloading: 'Downloading speech model',
      assistantSpeechReady: 'Local voice is ready',
      assistantSpeechUnavailable: 'Voice is unavailable; type a command instead.',
      assistantModelHint: 'Ambiguous requests use the current model',
      assistantExamples: 'Try: tidy · tidy the selection · move A to the right of B',
      more: 'More',
      tidy: 'Tidy',
      tidySelected: 'Tidy selection',
      tidyGrid: 'Grid',
      tidyGridHint: 'Line cards up in even rows',
      tidyCatalog: 'Chapters',
      tidyCatalogHint: 'One group per chapter',
      tidyTree: 'Questions',
      tidyTreeHint: 'Broad questions on the left',
      tidyRestore: 'Restore layout',
      group: 'Group',
      mergeGroups: 'Merge groups',
      wrapGroup: 'Wrap',
      groupHint: 'Grouping again wraps a larger section around the ones you already have. Drag the outer tint and the inner groups move with it.',
      groupTitle: 'Group title',
      groupNamePlaceholder: 'Name this group',
      groupColor: 'Group color',
      ungroup: 'Ungroup',
      tidyHint: 'Switch among three layouts. The first one can be restored.',
      viewBoard: 'Board',
      viewOntology: 'Ontology',
      ontology: 'Ontology',
      ontologyHint: 'The other outer view. Boxes are areas, questions run left to right, mentions cross areas. Nothing moves.',
      ontologyEmpty: 'No marked questions yet. Mark one with the question button, or write 1, 1-1 in a thought.',
      ontologyClose: 'Back to the board',
      assistantUndo: 'Undo',
      assistantSetupHint: 'The first use downloads the local speech model and asks for microphone permission; later recognition works offline.',
      assistantEmpty: 'Say a command, or type one.',
      assistantRecording: 'Recording',
      changelog: 'Changelog',
      search: 'Search',
      searchHint: 'Search every card title and body',
      searchPlaceholder: 'Title or body',
      searchEmpty: 'Nothing found',
      searchOpen: 'Open',
      searchIntoBox: 'New card box',
      searchPicked: '{n} selected',
      exportBoard: 'Export',
      exportTitle: 'Export as Markdown',
      exportSingle: 'One Markdown file',
      exportSingleHint: 'The whole board as one document: questions, cards and relations.',
      exportImages: 'Include card images',
      exportImagesHint: 'Images go into an assets folder in the zip',
      exportSingleImagesHint: 'A zip: one Markdown file plus an assets folder',
      exportSplit: 'One file per board',
      exportSplitHint: 'A zip with a folder per box, mirroring the hierarchy.',
      exportFailed: 'Export failed. Try again.',
      sources: 'Sources',
      sourcesTitle: 'Sources',
      sourcesHint: 'Pick a source. It opens on its own, instead of stacking everything in one dialog.',
      sourcesBack: 'All sources',
      sourcesPickOne: 'Pick a source',
      sourcesCopy: 'Copy',
      sourcesCopied: 'Copied',
      sourcesWeread: 'WeRead',
      sourcesWereadOn: 'Connected {hint}',
      sourcesWereadOff: 'Not connected',
      sourcesGetnote: 'Dedao Brain',
      sourcesGetnoteHint: 'Paste the whole block copied from the platform. The Client ID and secret are split here.',
      sourcesGetnotePaste: 'API Key: gk_live_…\nClient ID: cli_…',
      sourcesGetnoteClient: 'cli_…',
      sourcesGetnoteKey: 'gk_live_…',
      sourcesGetnoteOpen: 'Open the platform',
      sourcesGetnoteEmpty: 'No knowledge bases yet.',
      sourcesGetnoteMore: 'Load more',
      sourcesGetnoteLoad: 'Load bases',
      sourcesGetnoteSync: 'Sync {n}',
      sourcesGetnoteNotes: '{n} notes',
      sourcesGetnoteBack: 'All bases',
      sourcesGetnoteSearchNotes: 'Search notes in this base',
      sourcesGetnoteNoteEmpty: 'No notes in this base.',
      sourcesGetnoteSyncNotes: 'Sync {n} notes',
      sourcesGetnotePick: 'Open a base, then pick the notes to pull.',
      sourcesGetnoteBox: 'Into',
      sourcesGetnoteNewBox: 'New',
      sourcesGithub: 'GitHub',
      sourcesGithubHint: 'Paste your own token with read access. Read only; pull the repos you pick.',
      sourcesGithubToken: 'ghp_… or github_pat_…',
      sourcesGithubOpen: 'Open the token page',
      sourcesGithubEmpty: 'No repositories yet.',
      sourcesGithubLoad: 'Load repos',
      sourcesGithubSync: 'Sync {n}',
      sourcesStep1: '① Install the skill',
      sourcesStep1Hint: 'Send this line to your AI assistant, or run it in a terminal.',
      sourcesStep2: '② Get an API key',
      sourcesStep2Hint: 'Open the WeRead skills page for a key and paste it below. Stored locally, never sent back.',
      sourcesOpenPage: 'Open the page',
      sourcesKeyPlaceholder: 'wrk-…',
      sourcesSaveKey: 'Save and verify',
      sourcesChangeKey: 'Change key',
      sourcesClearKey: 'Disconnect',
      sourcesBooks: 'Load shelf',
      sourcesBooksLoading: 'Loading…',
      sourcesBooksEmpty: 'No notes to pull for this book.',
      sourcesPull: 'Pull into board',
      sourcesSync: 'Sync {n} books',
      sourcesWereadBox: 'Into',
      sourcesWereadNewBox: 'New',
      sourcesSetup: 'Setup',
      sourcesSetupHide: 'Hide setup',
      sourcesPullShape: 'Each book becomes one card box. Highlights line up by chapter, left to right; a thought sits to the right of its highlight and a line joins them. Syncing again adds only what is new, and an untouched book is rearranged by chapter.',
      sourcesPulledBadge: 'Pulled',
      sourcesPreview: 'Will create {n} card boxes',
      sourcesPreviewInto: 'Into “{name}”',
      sourcesPreviewLine: '{cards} cards',
      sourcesPreviewEmpty: 'Pick the books to sync.',
      sourcesSelected: '{n} selected',
      sourcesPullBusy: 'Pulling…',
      sourcesPickBooks: 'Pick books (nothing syncs wholesale)',
      sourcesPickAll: 'All',
      sourcesPickNone: 'None',
      sourcesSearchBooks: 'Search title or author',
      sourcesInclude: 'Include',
      sourcesHighlights: 'Highlights',
      sourcesThoughts: 'Thoughts',
      sourcesPopular: 'Popular',
      sourcesReviews: 'Reviews',
      sourcesBookmarks: 'Bookmarks',
      sourcesShelfNew: 'Not pulled',
      sourcesShelfDone: 'Pulled',
      sourcesShelfAll: 'All',
      sourcesPulledAt: 'Pulled {when}',
      sourcesNoteAt: 'Notes {when}',
      sourcesNothingNew: 'Nothing new. The board was left as it is.',
      sourcesNewOnly: 'Added {n} new cards. Existing ones stayed.',
      sourcesNeedBook: 'Pick at least one book.',
      sourcesNeedKind: 'Pick what to pull.',
      sourcesExport: 'Export',
      sourcesPulled: 'Placed on {board}: {n} new cards, {links} relations. Double-click the box; chapters run left to right.',
      sourcesNoKey: 'Save an API key first.',
      sourcesBadKey: 'The key did not verify. Check that you copied all of it.',
      sourcesFailed: 'Did not work. Try again.',
      sourcesObsidian: 'Obsidian',
      sourcesObsidianHint: 'Send to Obsidian in the export menu writes into your local vault, split by box level.',
      sourcesFiles: 'Drop files',
      sourcesFilesHint: 'Drop .md, .txt or .json on the canvas; headings or paragraphs become cards.',
      sourcesMcp: 'Other AI (MCP / CLI)',
      sourcesMcpShort: 'Other AI',
      sourcesMcpHint: 'An AI with this MCP can read the board. Hand to Codex copies a prompt for the board you are on.',
      handoffCodex: 'To Codex',
      handoffCodexHint: 'Copy a prompt for this board to paste into Codex or Grok Build',
      handoffCopied: 'Copied. Paste it into Codex or Grok Build',
      handoffFailed: 'Copy failed. Try again',
      intakeEmpty: 'Nothing in those files became a card',
      intakeFailed: 'Import failed',
      obsidianTitle: 'Send to Obsidian',
      obsidianSend: 'Write to this vault',
      obsidianFolder: 'Folder',
      obsidianNone: 'No Obsidian vault found. Open Obsidian once first.',
      obsidianDone: 'Written to Obsidian: {folder} ({files} files)',
      obsidianFailed: 'Write failed. Check the vault path.',
      exportEmpty: 'The board is empty.',
      changelogTitle: 'Changelog',
      changelogSubtitle: 'Wisdom board features and timeline',
      changelogDone: 'Shipped',
      changelogPlanned: 'Planned',
      changelogKindFeature: 'New',
      changelogKindExperience: 'Experience',
      changelogKindFix: 'Fix',
      changelogKindData: 'Data',
      changelogNote: 'Recorded for later; not implemented yet.',
      changelogFooter: 'Wisdom board · 全意 AI 出海 · 徐泉',
      changelogIntro: 'Newest first. Each entry has a version; small changes bump only the last number.',
      changelogPlannedIntro: 'Recorded only; not implemented until scheduled.',
      changelogCollapse: 'Collapse changelog',
      changelogEmpty: 'No entries here yet.',
      draw: 'Draw',
      drawHint: 'Pick a tool, then drag on empty space. Click again to turn it off.',
      drawSelect: 'Select',
      drawPen: 'Pen',
      drawLine: 'Line',
      drawArrow: 'Arrow',
      drawRect: 'Rectangle',
      drawEllipse: 'Ellipse',
      drawEraser: 'Eraser',
      present: 'Present',
      presentHint: 'Highlighter marks stay on a temporary layer. Click again to exit and clear them.',
      presentBadge: 'Presenting · marks are not saved',
      presentMarker: 'Highlighter',
      presentPen: 'Write',
      presentEraser: 'Eraser',
      presentSelect: 'Move',
      presentExit: 'Exit presentation',
      connect: 'Connect',
      connectActive: 'Connecting',
      connectPickStart: 'Click a card to start',
      connectPickEnd: 'Click another card to finish',
      connectCreated: 'Connected. Pick another start card.',
      connectExists: 'Those two cards are already connected',
      connectHint: 'Connect mode: click a start card, then an end card. Or drag the dot on a card’s right edge. Esc exits.',
      openDetails: 'Open details',
      expandDetails: 'Expand details',
      dockDetails: 'Dock on the right',
      tags: 'Tags',
      tagHint: 'Tag cards, then switch between them',
      tagFilterAll: 'All cards',
      tagAdd: 'Add tag',
      tagNew: 'New tag',
      tagNewGroup: 'New group',
      tagManage: 'Manage tags',
      tagEmpty: 'No tags yet. Create one, or add it on a card.',
      tagGroupEmpty: 'No tags in this group',
      tagUngrouped: 'Ungrouped',
      tagRename: 'Rename',
      tagDelete: 'Delete tag',
      tagDeleteGroup: 'Delete group',
      tagDeleteConfirm: 'Delete this tag? The cards stay, they just lose it.',
      tagName: 'Tag name',
      tagGroupName: 'Group name',
      tagCards: 'cards',
      tagNameCol: 'Card',
      tagBoardCol: 'Board',
      library: 'Card library',
      libraryHint: 'See every card, then jump back to its board',
      libraryEmpty: 'No cards yet',
      librarySearch: 'Find a card or box',
      libraryCards: 'Cards',
      libraryBoxes: 'Boxes',
      tagNone: 'No cards with this tag',
      cardDetails: 'Card details',
      collapseDetails: 'Collapse details',
      widenDetails: 'Widen details',
      narrowDetails: 'Narrow details',
      connectionDetails: 'Connection',
      untitled: 'Untitled card',
      untitledBoard: 'Untitled board',
      cardTitle: 'Card title',
      cardBody: 'Write something…',
      color: 'Color',
      connections: 'connections',
      close: 'Close',
      startConnect: 'Connect from this card',
      deleteCard: 'Delete card',
      deleteCardConfirm: 'Delete this card? Its connections will go too.',
      deleteEdge: 'Delete connection',
      deleteStroke: 'Delete this stroke',
      strokeEditHint: 'Drag either end to reshape, or the line to move it',
      deleteSelected: 'Delete selected',
      deleteSelectedConfirm: 'Delete the {n} selected items? Boxes are deleted with everything inside, and their connections go too.',
      edgeNote: 'Drag either card and the line follows.',
      saveSaved: 'Saved',
      saveSaving: 'Saving',
      saveLocal: 'Local only',
      loading: 'Loading the wisdom board…',
      emptyTitle: 'Empty board',
      emptyHint: 'Double-click empty space to write a card. After a screenshot, press Command+V to drop it on the board.',
      cardTypeLabel: 'Type',
      typeNote: 'Note',
      typeThinking: 'Way of thinking',
      typeQuestion: 'Question',
      typeModel: 'Model',
      typePerson: 'Person',
      typeConcept: 'Concept',
      typePersuasion: 'Persuasion',
      questionLevel: 'Question level',
      levelBasic: 'Basic',
      levelSpecific: 'Specific',
      markQuestion: 'Mark as question',
      unmarkQuestion: 'Unmark question',
      questionKind: 'Question kind',
      kindWhat: 'What',
      kindWhy: 'Why',
      kindHow: 'How',
      kindWhether: 'Whether',
      parentQuestion: 'Parent question',
      modelLevel: 'Model level',
      levelExperience: 'Experience',
      levelMethod: 'Method',
      levelPrinciple: 'Principle',
      levelPhilosophy: 'Philosophy',
      facet: 'Feel or reason',
      facetFeel: 'Feel',
      facetReason: 'Reason',
      sourceTitle: 'Source',
      sourceLoc: 'Location',
      sourceOpen: 'Open',
      reuseTitle: 'This card already exists',
      reuseUse: 'Use the existing card',
      reuseCreate: 'Create anyway',
      questionTree: 'Questions',
      questionCollapse: 'Collapse questions',
      questionExpand: 'Expand questions',
      questionEmptyHint: 'No questions yet. Use + to add one.',
      noQuestions: 'New question',
      newQuestion: 'New question',
      modelTool: 'Model',
      modelMatrix: 'Matrix',
      modelMindmap: 'Mind map',
      modelPyramid3: 'Pyramid, 3',
      modelPyramid4: 'Pyramid, 4',
      modelTriangle: 'Triangle model',
      saveModel: 'Save to library',
      deleteFigure: 'Delete this model',
      figureHint: 'Drag an existing card into a slot',
      decompose: 'Decompose',
      decomposeHint: 'Paste a passage. Nothing is saved until you confirm.',
      decomposeNeedModel: 'Configure a model before decomposing',
      decomposeConfirm: 'Write it in',
      decomposeCancel: 'Cancel',
      decomposeEmpty: 'Paste a passage first',
      relLabel: 'Relation',
      relNone: 'Plain line',
      relBelongs: 'Belongs',
      relSimilar: 'Similar',
      relAnswers: 'Answers',
      relPlaced: 'Placed',
      relProposes: 'Proposes',
      relSupports: 'Supports',
      relMentions: 'Mentions',
      pasteImage: 'Image',
      pasteImageHint: 'Paste or choose an image. It stays on this card.',
      removeImage: 'Remove this image',
      imageLimit: 'A card can hold at most 6 images',
      imageTooBig: 'That image is over 4MB and was not added',
      imageFailed: 'The image was not added. Try again.',
      imageNeedCard: 'No card was selected, so a new image card was added',
      imageNone: 'No image on the clipboard. Take a screenshot, then press Command+V',
      imageBox: 'Boxes cannot hold images. Select a card.',
      zoomIn: 'Zoom in',
      zoomOut: 'Zoom out',
      zoomReset: 'Reset view',
    }

    const DICTS = { zh: ZH, en: EN, ja: EN, es: EN, fr: EN, de: EN, ru: EN, pt: EN }
    const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
    const IMAGE_ID = /^img[a-f0-9]{16}$/

    function sanitizeImages(raw) {
      if (!Array.isArray(raw)) return []
      const images = []
      const seen = new Set()
      for (const item of raw.slice(0, MAX_CARD_IMAGES)) {
        if (!isRecord(item) || seen.has(item.id) || !IMAGE_ID.test(item.id)) continue
        if (!IMAGE_MIME.includes(item.mime)) continue
        seen.add(item.id)
        images.push({
          id: item.id,
          mime: item.mime,
          w: Math.min(20000, Math.max(0, Math.round(Number(item.w) || 0))),
          h: Math.min(20000, Math.max(0, Math.round(Number(item.h) || 0))),
        })
      }
      return images
    }

    function oneOf(value, allowed) {
      return allowed.includes(value) ? value : ''
    }

    /** 只认 http / https。别的文字不是链接，不要拿去打开。 */
    function sourceLink(value) {
      const text = String(value || '').trim()
      if (text === '' || text.length > 2000 || /[\s<>]/.test(text)) return ''
      try {
        const url = new URL(text)
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
        return url.href
      } catch {
        return ''
      }
    }

    function sanitizeTags(raw) {
      if (!Array.isArray(raw)) return []
      const groups = []
      const groupIds = new Set()
      const tags = []
      const tagIds = new Set()
      const names = new Set()
      for (const item of raw.slice(0, 200)) {
        if (!isRecord(item)) continue
        const id = idAt(item.id)
        const name = textAt(item.name, 40).trim()
        if (id === '' || name === '' || groupIds.has(id) || names.has(name)) continue
        groupIds.add(id)
        names.add(name)
        groups.push({ id, name })
      }
      for (const item of raw.slice(0, 400)) {
        if (!isRecord(item) || !Array.isArray(item.tags)) continue
        for (const tag of item.tags.slice(0, 80)) {
          if (!isRecord(tag)) continue
          const id = idAt(tag.id)
          const name = textAt(tag.name, 40).trim()
          const key = name.toLocaleLowerCase()
          if (id === '' || name === '' || tagIds.has(id) || names.has(key)) continue
          tagIds.add(id)
          names.add(key)
          tags.push({ id, name, groupId: groupIds.has(tag.groupId) ? tag.groupId : '' })
        }
      }
      return groups.map((group) => ({ ...group, tags: tags.filter((tag) => tag.groupId === group.id) }))
        .concat(tags.some((tag) => tag.groupId === '') ? [{ id: '', name: '', tags: tags.filter((tag) => tag.groupId === '') }] : [])
    }

    function sanitizeCardTags(raw, known) {
      if (!Array.isArray(raw) || known.size === 0) return []
      return Array.from(new Set(raw.filter((id) => typeof id === 'string' && known.has(id)))).slice(0, 12)
    }

    function sanitizeMeta(item, kind) {
      if (kind !== 'note') {
        return { type: '', questionLevel: '', questionKind: '', parentQuestionId: '', modelLevel: '', facet: '', source: { title: '', loc: '' } }
      }
      const type = oneOf(item.type, CARD_TYPES)
      const source = isRecord(item.source) ? item.source : {}
      return {
        type,
        questionLevel: type === 'question' ? oneOf(item.questionLevel, QUESTION_LEVELS) : '',
        questionKind: type === 'question' ? oneOf(item.questionKind, QUESTION_KINDS) : '',
        parentQuestionId: type === 'question' ? textAt(item.parentQuestionId, 80) : '',
        modelLevel: type === 'model' ? oneOf(item.modelLevel, MODEL_LEVELS) : '',
        facet: type === 'persuasion' ? oneOf(item.facet, FACETS) : '',
        source: { title: textAt(source.title, 200), loc: textAt(source.loc, 120) },
      }
    }

    function sanitizeGroups(raw, cardIds) {
      if (!Array.isArray(raw)) return []
      const groups = []
      const used = new Set()
      const taken = new Set()
      for (const item of raw.slice(0, 200)) {
        if (!isRecord(item)) continue
        const id = idAt(item.id)
        if (used.has(id)) continue
        const cardList = []
        const source = Array.isArray(item.cardIds) ? item.cardIds : []
        for (const cardId of source.slice(0, 200)) {
          const clean = textAt(cardId, 80)
          if (clean === '' || !cardIds.has(clean) || taken.has(clean)) continue
          taken.add(clean)
          cardList.push(clean)
        }
        used.add(id)
        groups.push({
          id,
          title: textAt(item.title, 80),
          color: COLORS.includes(item.color) ? item.color : 'blue',
          cardIds: cardList,
          parentId: textAt(item.parentId, 80),
        })
      }
      const ids = new Set(groups.map((group) => group.id))
      for (const group of groups) {
        if (group.parentId === group.id || !ids.has(group.parentId)) group.parentId = ''
      }
      for (const group of groups) {
        const seen = new Set([group.id])
        let cursor = group.parentId
        while (cursor !== '') {
          if (seen.has(cursor)) {
            group.parentId = ''
            break
          }
          seen.add(cursor)
          const parent = groups.find((item) => item.id === cursor)
          cursor = parent === undefined ? '' : parent.parentId
        }
      }
      const depthOf = (group) => {
        let depth = 1
        let cursor = group.parentId
        while (cursor !== '' && depth < 4) {
          depth += 1
          const parent = groups.find((item) => item.id === cursor)
          cursor = parent === undefined ? '' : parent.parentId
        }
        return depth
      }
      for (const group of groups) {
        if (depthOf(group) > 3) group.parentId = ''
      }
      return groups.filter((group) => group.cardIds.length > 0 || groups.some((item) => item.parentId === group.id))
    }

    function sanitizeStrokes(raw) {
      if (!Array.isArray(raw)) return []
      const strokes = []
      for (const item of raw.slice(0, 400)) {
        if (!isRecord(item) || !Array.isArray(item.points)) continue
        const points = []
        for (const point of item.points.slice(0, 800)) {
          if (!isRecord(point)) continue
          points.push({
            x: clamp(numberAt(point.x, 0), -100000, 100000),
            y: clamp(numberAt(point.y, 0), -100000, 100000),
          })
        }
        if (points.length < 2) continue
        const tool = ['pen', 'line', 'arrow', 'rect', 'ellipse'].includes(item.tool) ? item.tool : 'pen'
        strokes.push({ id: idAt(item.id), tool, points })
      }
      return strokes
    }

    function sanitizeFigures(raw, cardIds) {
      if (!Array.isArray(raw)) return []
      const figures = []
      const used = new Set()
      for (const item of raw.slice(0, 200)) {
        if (!isRecord(item) || FIGURE_SLOTS[item.template] === undefined) continue
        const id = idAt(item.id)
        if (used.has(id)) continue
        used.add(id)
        const preset = FIGURE_SIZE[item.template]
        const slots = {}
        const source = isRecord(item.slots) ? item.slots : {}
        for (const key of FIGURE_SLOTS[item.template]) {
          const slot = isRecord(source[key]) ? source[key] : {}
          const cardId = textAt(slot.cardId, 80)
          slots[key] = { label: textAt(slot.label, 80), cardId: cardIds.has(cardId) ? cardId : '' }
        }
        figures.push({
          id,
          template: item.template,
          title: textAt(item.title, 120),
          x: clamp(numberAt(item.x, 80), -100000, 100000),
          y: clamp(numberAt(item.y, 60), -100000, 100000),
          w: clamp(numberAt(item.w, preset.w), 280, 1800),
          h: clamp(numberAt(item.h, preset.h), 220, 1600),
          slots,
        })
      }
      return figures
    }

    function sanitizeLibrary(raw) {
      if (!Array.isArray(raw)) return []
      const items = []
      const used = new Set()
      for (const item of raw.slice(0, 100)) {
        if (!isRecord(item) || FIGURE_SLOTS[item.template] === undefined) continue
        const id = idAt(item.id)
        if (used.has(id)) continue
        used.add(id)
        const slots = {}
        const source = isRecord(item.slots) ? item.slots : {}
        for (const key of FIGURE_SLOTS[item.template]) {
          const slot = isRecord(source[key]) ? source[key] : {}
          slots[key] = { label: textAt(slot.label, 80) }
        }
        items.push({ id, title: textAt(item.title, 120), template: item.template, slots })
      }
      return items
    }

    function cardUses(cardId, doc) {
      if (doc === null || cardId === '') return 0
      let count = 0
      for (const board of doc.boards) {
        for (const card of board.cards) {
          if (card.id !== cardId && Array.isArray(card.mentions) && card.mentions.includes(cardId)) count += 1
        }
        for (const edge of board.edges) {
          if (edge.rel && (edge.from === cardId || edge.to === cardId)) count += 1
        }
        for (const figure of board.figures || []) {
          for (const slot of Object.values(figure.slots || {})) {
            if (slot.cardId === cardId) count += 1
          }
        }
      }
      return count
    }

    function findReusableCards(doc, query, type) {
      if (doc === null) return []
      const needle = String(query || '').trim().toLowerCase()
      const matches = []
      for (const board of doc.boards) {
        for (const card of board.cards) {
          if (card.kind === 'shape') continue
          if (type && (card.type || '') !== type) continue
          const title = (card.title || '').trim()
          if (needle !== '' && !title.toLowerCase().includes(needle) && !(card.body || '').toLowerCase().includes(needle)) continue
          matches.push({ card, board })
        }
      }
      return matches
    }

    function sniffImage(buffer) {
      if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image/png'
      if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg'
      if (buffer.length >= 6 && buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) return 'image/gif'
      if (buffer.length >= 12 && buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[8] === 0x57 && buffer[9] === 0x45) return 'image/webp'
      return ''
    }

    function namedImage(file, mime) {
      if (IMAGE_MIME.includes(file.type) && file.type === mime) return file
      const ext = mime === 'image/jpeg' ? 'jpg' : mime.slice('image/'.length)
      return new File([file], file.name && file.name !== '' ? file.name : `paste.${ext}`, { type: mime })
    }

    function clipboardLooksLikeImage(clipboard) {
      if (clipboard === null || clipboard === undefined) return false
      const items = clipboard.items === undefined ? [] : [...clipboard.items]
      for (const item of items) {
        if (typeof item.type === 'string' && item.type.startsWith('image/')) return true
        if (item.kind === 'file' && (item.type === '' || item.type.startsWith('image/'))) return true
      }
      if (clipboard.files !== undefined) {
        for (const file of clipboard.files) {
          if (file.type === '' || file.type.startsWith('image/')) return true
        }
      }
      return false
    }

    /** Screenshots often arrive as files with an empty type. Trust the bytes. */
    async function imageFilesFrom(clipboard) {
      if (clipboard === null || clipboard === undefined) return []
      const found = []
      const items = clipboard.items === undefined ? [] : [...clipboard.items]
      for (const item of items) {
        if (item.kind !== 'file') continue
        const file = item.getAsFile()
        if (file !== null) found.push(file)
      }
      if (found.length === 0 && clipboard.files !== undefined) {
        for (const file of clipboard.files) found.push(file)
      }
      const images = []
      for (const file of found) {
        if (IMAGE_MIME.includes(file.type)) {
          images.push(file)
          continue
        }
        if (file.type !== '' && !file.type.startsWith('image/')) continue
        const mime = sniffImage(new Uint8Array(await file.slice(0, 16).arrayBuffer()))
        if (mime !== '') images.push(namedImage(file, mime))
      }
      return images
    }
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
    const textAt = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '')
    const numberAt = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)

    function splitInline(value) {
      const lines = String(value).split('\n')
      const title = (lines.shift() || '').replace(/\s+$/, '')
      const body = lines.join('\n').replace(/^\n+/, '')
      return { title: title.slice(0, 300), body: body.slice(0, 20000) }
    }

    function normalizeCommandName(value) {
      return String(value || '')
        .toLowerCase()
        .replace(/[\s\u3000「」『』“”"'`，。！？、：:；;（）()]/g, '')
        .replace(/的?(卡片|白板|盒子)$/, '')
    }

    function formatImportDate(value) {
      if (typeof value !== 'string' || value === '') return ''
      const date = new Date(value)
      return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString()
    }

    function encodeWave(samples) {
      const bytes = new Uint8Array(44 + samples.length * 2)
      const view = new DataView(bytes.buffer)
      const text = (at, value) => { for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i) }
      text(0, 'RIFF'); view.setUint32(4, bytes.length - 8, true); text(8, 'WAVE'); text(12, 'fmt ')
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
      view.setUint32(24, 16000, true); view.setUint32(28, 32000, true)
      view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data')
      view.setUint32(40, samples.length * 2, true)
      for (let i = 0; i < samples.length; i += 1) {
        const sample = Math.max(-1, Math.min(1, samples[i]))
        view.setInt16(44 + i * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true)
      }
      return bytes
    }

    function audioBase64(bytes) {
      let text = ''
      for (let i = 0; i < bytes.length; i += 8192) {
        text += String.fromCharCode(...bytes.subarray(i, i + 8192))
      }
      return btoa(text)
    }

    /** One microphone take, resampled to the canonical 16 kHz mono WAV. */
    class MicRecording {
      constructor() {
        this.stream = undefined
        this.recorder = undefined
        this.context = undefined
        this.chunks = []
        this.cancelled = false
      }

      async start() {
        if (typeof MediaRecorder === 'undefined' || typeof AudioContext === 'undefined') {
          throw new Error('audio-unavailable')
        }
        const devices = navigator.mediaDevices
        if (!devices) throw new Error('audio-unavailable')
        try {
          this.stream = await devices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
            video: false,
          })
        } catch (error) {
          if (error && error.name === 'NotAllowedError') throw new Error('permission')
          if (error && (error.name === 'NotFoundError' || error.name === 'OverconstrainedError')) throw new Error('device-missing')
          throw error
        }
        if (this.cancelled) {
          this.stream.getTracks().forEach((track) => track.stop())
          this.stream = undefined
          throw new Error('cancelled')
        }
        this.context = new AudioContext()
        this.recorder = new MediaRecorder(this.stream)
        this.recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) this.chunks.push(event.data)
        }
        this.recorder.start()
      }

      async stop(maxSeconds) {
        const recorder = this.recorder
        const context = this.context
        if (!recorder || !context || recorder.state !== 'recording') {
          await this.dispose()
          throw new Error('empty')
        }
        try {
          await new Promise((resolve, reject) => {
            recorder.onstop = () => resolve()
            recorder.onerror = () => reject(new Error('empty'))
            recorder.stop()
          })
          this.stream?.getTracks().forEach((track) => track.stop())
          const blob = new Blob(this.chunks, { type: recorder.mimeType })
          if (blob.size === 0) throw new Error('empty')
          const decoded = await context.decodeAudioData(await blob.arrayBuffer())
          const offline = new OfflineAudioContext(1, Math.max(1,
            Math.floor(Math.min(decoded.duration, maxSeconds) * 16000)), 16000)
          const source = offline.createBufferSource()
          source.buffer = decoded
          source.connect(offline.destination)
          source.start()
          const rendered = await offline.startRendering()
          return encodeWave(rendered.getChannelData(0))
        } finally {
          await this.dispose()
        }
      }

      async dispose() {
        this.cancelled = true
        this.stream?.getTracks().forEach((track) => track.stop())
        this.stream = undefined
        if (this.recorder && this.recorder.state === 'recording') {
          try { this.recorder.stop() } catch (_) {}
        }
        this.recorder = undefined
        const context = this.context
        this.context = undefined
        this.chunks = []
        if (context && context.state !== 'closed') {
          try { await context.close() } catch (_) {}
        }
      }
    }

    function uid(prefix) {
      const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 12)
        : Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
      return `${prefix}_${random}`
    }

    function idAt(value) {
      const text = textAt(value, 80).trim()
      return text === '' ? uid('id') : text
    }

    const CHANGELOG_CARD_COLOR = {
      feature: 'yellow',
      experience: 'blue',
      fix: 'green',
      data: 'orange',
    }

    const CHANGELOG_KIND_TEXT = {
      feature: '新功能',
      experience: '体验',
      fix: '修复',
      data: '数据',
    }

    function changelogCardId(entry) {
      const version = String(entry.version || '').trim() || 'planned'
      const title = String(entry.title || '更新').trim()
      const base = `sys-cl-${version}-${title}`.replace(/\s+/g, '').slice(0, 72)
      return base === '' ? 'sys-cl-entry' : base
    }

    function changelogCardBody(entry) {
      const kind = CHANGELOG_KIND_TEXT[entry.kind] || ''
      const head = [entry.when, kind].filter(Boolean).join(' · ')
      const lines = (Array.isArray(entry.items) ? entry.items : [])
        .map((item) => {
          if (!Array.isArray(item) || item.length === 0) return ''
          const label = String(item[0] || '').trim()
          const note = String(item[1] || '').trim()
          if (label === '') return note
          return note === '' ? label : `${label}\n${note}`
        })
        .filter((line) => line !== '')
      return [head, ...lines].filter(Boolean).join('\n\n').slice(0, 80000)
    }

    function emptyNoteMeta() {
      return {
        type: '',
        questionLevel: '',
        questionKind: '',
        parentQuestionId: '',
        modelLevel: '',
        facet: '',
        source: { title: '', loc: '' },
      }
    }

    /** 系统默认的「更新日志」盒。已有的不重排，缺的才补；刷新不会加两遍。 */
    function ensureChangelogBox(root, boards, byId) {
      if (root === undefined || root === null) return
      let board = byId.get(SYS_CHANGELOG_BOARD)
      if (board === undefined) {
        board = {
          id: SYS_CHANGELOG_BOARD,
          parentId: root.id,
          title: '更新日志',
          cards: [],
          edges: [],
          strokes: [],
          view: { x: 18, y: 18, zoom: 0.9 },
          figures: [],
          groups: [],
        }
        boards.push(board)
        byId.set(board.id, board)
      }
      if (board.parentId === null || board.parentId === board.id || !byId.has(board.parentId)) {
        board.parentId = root.id
      }
      const parent = byId.get(board.parentId) || root
      let box = parent.cards.find((card) => card.kind === 'board' && card.boardId === board.id)
      if (box === undefined) {
        const boxCount = parent.cards.filter((card) => card.kind === 'board').length
        box = {
          id: SYS_CHANGELOG_BOX,
          kind: 'board',
          boardId: board.id,
          shape: 'rect',
          title: board.title.trim() || '更新日志',
          body: '',
          color: 'gray',
          x: 48 + (boxCount % 3) * 430,
          y: 44 + Math.floor(boxCount / 3) * 360,
          w: BOX_W,
          h: BOX_H,
          mentions: [],
          images: [],
          ...emptyNoteMeta(),
        }
        if (parent.cards.some((card) => card.id === box.id)) box.id = `${SYS_CHANGELOG_BOX}-box`
        parent.cards.push(box)
      }
      const used = new Set(boards.flatMap((item) => item.cards.map((card) => card.id)))
      const shipped = CHANGELOG.filter((entry) => entry.state === 'done' && String(entry.version || '') !== '')
      for (const entry of shipped) {
        const id = changelogCardId(entry)
        if (used.has(id)) continue
        used.add(id)
        const index = board.cards.length
        const version = String(entry.version)
        board.cards.push({
          id,
          kind: 'note',
          boardId: '',
          shape: 'rect',
          title: `V${version} ${entry.title}`.trim().slice(0, 300),
          body: changelogCardBody(entry),
          color: CHANGELOG_CARD_COLOR[entry.kind] || 'yellow',
          x: 48 + (index % 3) * 250,
          y: 48 + Math.floor(index / 3) * 170,
          w: NOTE_W,
          h: 160,
          mentions: [],
          images: [],
          ...emptyNoteMeta(),
          source: { title: '智慧白板', loc: version.slice(0, 120) },
        })
      }
    }

    function normalizeDoc(raw) {
      if (!isRecord(raw) || raw.version !== 1 || !Array.isArray(raw.boards)) return null
      const boards = []
      const boardIds = new Set()
      for (const candidate of raw.boards.slice(0, 2000)) {
        if (!isRecord(candidate)) continue
        const id = idAt(candidate.id)
        if (boardIds.has(id)) continue
        boardIds.add(id)
        const cards = []
        const cardIds = new Set()
        for (const item of (Array.isArray(candidate.cards) ? candidate.cards : []).slice(0, 1000)) {
          if (!isRecord(item)) continue
          const cardId = idAt(item.id)
          if (cardIds.has(cardId)) continue
          cardIds.add(cardId)
          const kind = item.kind === 'board' ? 'board' : item.kind === 'shape' ? 'shape' : 'note'
          const shape = SHAPES.includes(item.shape) ? item.shape : 'rect'
          const preset = kind === 'shape' ? SHAPE_SIZE[shape] : null
          const size = clampSize(kind,
            numberAt(item.w, kind === 'board' ? BOX_W : preset ? preset.w : NOTE_W),
            numberAt(item.h, kind === 'board' ? BOX_H : preset ? preset.h : NOTE_H))
          cards.push({
            id: cardId,
            kind,
            boardId: kind === 'board' ? textAt(item.boardId, 80) : '',
            shape,
            title: textAt(item.title, 300),
            body: textAt(item.body, 80000),
            color: COLORS.includes(item.color) ? item.color : (kind === 'shape' ? 'blue' : 'white'),
            x: clamp(numberAt(item.x, 40), -100000, 100000),
            y: clamp(numberAt(item.y, 40), -100000, 100000),
            w: size.w,
            h: size.h,
            mentions: Array.isArray(item.mentions)
              ? Array.from(new Set(item.mentions.filter((id) => typeof id === 'string').slice(0, 100)))
              : [],
            images: kind === 'shape' ? [] : sanitizeImages(item.images).slice(0, kind === 'board' ? 1 : 6),
            tags: kind === 'shape' ? [] : (Array.isArray(item.tags) ? item.tags.filter((id) => typeof id === 'string').slice(0, 12) : []),
            ...sanitizeMeta(item, kind),
          })
        }
        const edges = []
        const edgeIds = new Set()
        for (const item of (Array.isArray(candidate.edges) ? candidate.edges : []).slice(0, 2000)) {
          if (!isRecord(item)) continue
          const from = textAt(item.from, 80)
          const to = textAt(item.to, 80)
          if (from === to || !cardIds.has(from) || !cardIds.has(to)) continue
          const edgeId = idAt(item.id)
          if (edgeIds.has(edgeId)) continue
          edgeIds.add(edgeId)
          edges.push({
            id: edgeId,
            from,
            to,
            color: typeof item.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.color) ? item.color : EDGE_DEFAULT.color,
            width: item.width === 1 || item.width === 2 || item.width === 3 ? item.width : EDGE_DEFAULT.width,
            arrow: item.arrow === 'none' || item.arrow === 'both' ? item.arrow : 'end',
            curve: item.curve === 'straight' ? 'straight' : 'curved',
            dashed: item.dashed === true,
            rel: oneOf(item.rel, RELS),
          })
        }
        const view = isRecord(candidate.view) ? candidate.view : {}
        boards.push({
          id,
          parentId: textAt(candidate.parentId, 80) || null,
          title: textAt(candidate.title, 120).trim() || '白板',
          cards,
          edges,
          strokes: sanitizeStrokes(candidate.strokes),
          view: {
            x: clamp(numberAt(view.x, 24), -100000, 100000),
            y: clamp(numberAt(view.y, 24), -100000, 100000),
            zoom: clamp(numberAt(view.zoom, 1), 0.35, 2.5),
          },
          figures: sanitizeFigures(candidate.figures, cardIds),
          groups: sanitizeGroups(candidate.groups, cardIds),
        })
      }
      if (boards.length === 0) return null
      const byId = new Map(boards.map((board) => [board.id, board]))
      for (const board of boards) {
        let parent = board.parentId
        if (parent === null || parent === board.id || !byId.has(parent)) {
          board.parentId = null
          continue
        }
        const seen = new Set([board.id])
        let cursor = parent
        let valid = true
        while (cursor !== null) {
          if (seen.has(cursor)) { valid = false; break }
          seen.add(cursor)
          const ancestor = byId.get(cursor)
          if (ancestor === undefined) { valid = false; break }
          cursor = ancestor.parentId
        }
        if (!valid) board.parentId = null
      }
      if (!boards.some((board) => board.parentId === null)) boards[0].parentId = null
      for (const board of boards) {
        const cards = board.cards.filter((card) => {
          if (card.kind !== 'board') return true
          const target = byId.get(card.boardId)
          return target !== undefined && target.parentId === board.id
        })
        if (cards.length === board.cards.length) continue
        const ids = new Set(cards.map((card) => card.id))
        board.cards = cards
        board.edges = board.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to))
      }
      const hasBoardCards = boards.some((board) => board.cards.some((card) => card.kind === 'board'))
      let root = byId.get(textAt(raw.rootId, 80))
      if (root === undefined || root.parentId !== null) root = undefined
      if (root === undefined) {
        const topLevel = boards.filter((board) => board.parentId === null)
        const topTitles = new Set(topLevel.map((board) => board.title.trim()))
        root = topLevel.find((board) => ROOT_TITLES.includes(board.title.trim()))
          || topLevel.find((board) => board.cards.filter((card) =>
            card.title.trim() !== board.title.trim() && topTitles.has(card.title.trim())).length >= 2)
      }
      if (root === undefined) {
        root = {
          id: uid('root'),
          parentId: null,
          title: '卡片盒',
          cards: [],
          edges: [],
          view: { x: 18, y: 18, zoom: 0.9 },
        }
        boards.push(root)
        byId.set(root.id, root)
        boardIds.add(root.id)
      }
      if (!root.title.trim()) root.title = '卡片盒'
      for (const board of boards) {
        if (board.id !== root.id && board.parentId === null) board.parentId = root.id
      }
      const recoverCards = !hasBoardCards
      for (const parent of boards) {
        const children = boards.filter((child) => child.parentId === parent.id)
        for (const child of children) {
          let card = parent.cards.find((item) => item.kind === 'board' && item.boardId === child.id)
          if (card === undefined && recoverCards) {
            const match = parent.cards.find((item) => item.kind === 'note' && item.title.trim() === child.title.trim())
            if (match !== undefined) {
              match.kind = 'board'
              match.boardId = child.id
              match.title = child.title
              match.body = ''
              card = match
            }
          }
          if (card !== undefined) continue
          const boxCount = parent.cards.filter((item) => item.kind === 'board').length
          parent.cards.push({
            id: uid('c'),
            kind: 'board',
            boardId: child.id,
            shape: 'rect',
            title: child.title,
            body: '',
            color: 'white',
            x: 48 + (boxCount % 3) * 430,
            y: 44 + Math.floor(boxCount / 3) * 360,
          })
        }
      }
      const rootBoxes = root.cards.filter((card) => card.kind === 'board')
      const oldAutoGrid = rootBoxes.length > 0 && rootBoxes.every((card, index) =>
        card.x === 40 + (index % 4) * 250 && card.y === 40 + Math.floor(index / 4) * 160)
      if (raw.boxLayout !== 2 && oldAutoGrid) {
        rootBoxes.forEach((card, index) => {
          card.x = 48 + (index % 3) * 430
          card.y = 44 + Math.floor(index / 3) * 360
        })
        root.view = { x: 18, y: 18, zoom: 0.9 }
      }
      const tagGroups = sanitizeTags(raw.tagGroups)
      const knownTags = new Set(tagGroups.flatMap((group) => group.tags.map((tag) => tag.id)))
      for (const item of boards) {
        for (const card of item.cards) card.tags = sanitizeCardTags(card.tags, knownTags)
      }
      const validCardIds = new Set(boards.flatMap((item) => item.cards.map((card) => card.id)))
      for (const item of boards) {
        for (const card of item.cards) {
          if (!Array.isArray(card.mentions)) continue
          card.mentions = card.mentions.filter((id) => id !== card.id && validCardIds.has(id))
        }
      }
      const requestedActive = textAt(raw.activeBoardId, 80)
      const activeBoardId = byId.has(requestedActive) ? requestedActive : root.id
      const questions = new Map()
      for (const item of boards) {
        const localIds = new Set(item.cards.filter((card) => card.kind !== 'shape').map((card) => card.id))
        const claimed = new Set()
        for (let index = (item.figures || []).length - 1; index >= 0; index -= 1) {
          const figure = item.figures[index]
          for (const key of Object.keys(figure.slots)) {
            const cardId = figure.slots[key].cardId
            if (cardId === '' || !localIds.has(cardId) || claimed.has(cardId)) figure.slots[key].cardId = ''
            else claimed.add(cardId)
          }
        }
        for (const card of item.cards) {
          if (card.type === 'question') questions.set(card.id, card)
        }
      }
      for (const card of questions.values()) {
        if (card.parentQuestionId !== '' && !questions.has(card.parentQuestionId)) card.parentQuestionId = ''
        if (card.parentQuestionId === card.id) card.parentQuestionId = ''
      }
      for (const card of questions.values()) {
        const seen = new Set([card.id])
        let cursor = questions.get(card.parentQuestionId)
        while (cursor !== undefined) {
          if (seen.has(cursor.id)) { card.parentQuestionId = ''; break }
          seen.add(cursor.id)
          cursor = questions.get(cursor.parentQuestionId)
        }
      }
      ensureChangelogBox(root, boards, byId)
      const stillHas = boards.some((item) => item.id === activeBoardId)
      return {
        version: 1,
        boxLayout: 2,
        rootId: root.id,
        updatedAt: Math.max(0, numberAt(raw.updatedAt, 0)),
        activeBoardId: stillHas ? activeBoardId : root.id,
        modelLibrary: sanitizeLibrary(raw.modelLibrary),
        tagGroups,
        boards,
      }
    }

    /**
     * Choose which copy to show. The Host file wins when the browser mirror
     * belongs to a different document (a blank seed, or another profile), so
     * opening the board cannot overwrite saved cards. Same document: newer
     * timestamp wins, so an unsaved local edit is not dropped.
     */
    function pickStoredDoc(remote, local) {
      if (remote === null) return local
      if (local === null) return remote
      if (local.rootId !== remote.rootId) return remote
      return (local.updatedAt || 0) >= (remote.updatedAt || 0) ? local : remote
    }

    function boardSubtreeIds(boards, rootId) {
      const ids = new Set([rootId])
      let changed = true
      while (changed) {
        changed = false
        for (const board of boards) {
          if (board.parentId !== null && ids.has(board.parentId) && !ids.has(board.id)) {
            ids.add(board.id)
            changed = true
          }
        }
      }
      return ids
    }

    function createSeed() {
      const root = uid('root')
      const first = uid('b')
      const second = uid('b')
      const third = uid('b')
      const a = { id: uid('c'), kind: 'note', shape: 'rect', title: '欢迎来到白板', body: '双击空白处新建卡片。拖动卡片改变位置，从上下左右任一边的圆点拖到另一张卡片就能连线。', color: 'yellow', x: 28, y: 24 }
      const b = { id: uid('c'), kind: 'note', shape: 'rect', title: '卡片可以改颜色', body: '点选一张卡片，在右侧详情里换颜色、改文字；拖四角可以放大缩小。所有改动都会自动保存。', color: 'blue', x: 56, y: 156 }
      const c = { id: uid('c'), kind: 'note', shape: 'rect', title: '盒子可以有纵深', body: '点一下盒子会选中它，可以在右侧换颜色；再点一下进入下一层。盒子里还能继续建盒子。', color: 'green', x: 36, y: 288 }
      const box = { id: uid('c'), kind: 'board', boardId: second, shape: 'rect', title: '灵感收集', body: '', color: 'gray', x: 300, y: 36 }
      const rootBoxFirst = { id: uid('c'), kind: 'board', boardId: first, shape: 'rect', title: '我的白板', body: '', color: 'gray', x: 48, y: 44 }
      const rootBoxThird = { id: uid('c'), kind: 'board', boardId: third, shape: 'rect', title: '项目盒子', body: '', color: 'gray', x: 478, y: 44 }
      const e = { id: uid('c'), kind: 'note', shape: 'rect', title: '这是一个子盒子', body: '子盒子里也能放卡片和更深的盒子。顶部返回按钮会回到上一层。', color: 'purple', x: 32, y: 32 }
      const f = { id: uid('c'), kind: 'note', shape: 'rect', title: '继续向下', body: '把不同主题拆成盒子，外面先看盒子，进去再看里面的卡片。', color: 'orange', x: 48, y: 164 }
      return {
        version: 1,
        boxLayout: 2,
        rootId: root,
        updatedAt: 0,
        activeBoardId: root,
        boards: [
          {
            id: root,
            parentId: null,
            title: '卡片盒',
            cards: [rootBoxFirst, rootBoxThird],
            edges: [],
            view: { x: 18, y: 18, zoom: 0.9 },
          },
          {
            id: first,
            parentId: root,
            title: '我的白板',
            cards: [a, b, c, box],
            edges: [
              { id: uid('e'), from: a.id, to: b.id },
              { id: uid('e'), from: b.id, to: c.id },
            ],
            view: { x: 18, y: 18, zoom: 0.9 },
          },
          {
            id: second,
            parentId: first,
            title: '灵感收集',
            cards: [e, f],
            edges: [{ id: uid('e'), from: e.id, to: f.id }],
            view: { x: 24, y: 24, zoom: 1 },
          },
          {
            id: third,
            parentId: root,
            title: '项目盒子',
            cards: [],
            edges: [],
            view: { x: 24, y: 24, zoom: 1 },
          },
        ],
      }
    }

    function edgeGeometry(from, to, edge) {
      const style = edge || EDGE_DEFAULT
      const fromSize = cardSize(from)
      const toSize = cardSize(to)
      const ax = from.x + fromSize.w / 2
      const ay = from.y + fromSize.h / 2
      const bx = to.x + toSize.w / 2
      const by = to.y + toSize.h / 2
      const dx = bx - ax
      const dy = by - ay
      let sx
      let sy
      let ex
      let ey
      let c1x
      let c1y
      let c2x
      let c2y
      if (Math.abs(dx) >= Math.abs(dy) * 0.7) {
        sx = dx >= 0 ? from.x + fromSize.w : from.x
        ex = dx >= 0 ? to.x : to.x + toSize.w
        sy = ay
        ey = by
        if (style.curve === 'straight') {
          c1x = sx + (ex - sx) / 3
          c1y = sy + (ey - sy) / 3
          c2x = sx + ((ex - sx) * 2) / 3
          c2y = sy + ((ey - sy) * 2) / 3
        } else {
          const bend = Math.max(42, Math.abs(ex - sx) * 0.45)
          c1x = sx + (dx >= 0 ? bend : -bend)
          c1y = sy
          c2x = ex + (dx >= 0 ? -bend : bend)
          c2y = ey
        }
      } else {
        sx = ax
        ex = bx
        sy = dy >= 0 ? from.y + fromSize.h : from.y
        ey = dy >= 0 ? to.y : to.y + toSize.h
        if (style.curve === 'straight') {
          c1x = sx + (ex - sx) / 3
          c1y = sy + (ey - sy) / 3
          c2x = sx + ((ex - sx) * 2) / 3
          c2y = sy + ((ey - sy) * 2) / 3
        } else {
          const bend = Math.max(34, Math.abs(ey - sy) * 0.45)
          c1x = sx
          c1y = sy + (dy >= 0 ? bend : -bend)
          c2x = ex
          c2y = ey + (dy >= 0 ? -bend : bend)
        }
      }
      const path = style.curve === 'straight'
        ? `M ${sx} ${sy} L ${ex} ${ey}`
        : `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${ex} ${ey}`
      const mid = style.curve === 'straight'
        ? { x: (sx + ex) / 2, y: (sy + ey) / 2 }
        : {
            x: (sx + 3 * c1x + 3 * c2x + ex) / 8,
            y: (sy + 3 * c1y + 3 * c2y + ey) / 8,
          }
      return {
        d: path,
        start: { x: sx, y: sy },
        end: { x: ex, y: ey },
        mid,
        endAngle: Math.atan2(ey - c2y, ex - c2x),
        startAngle: Math.atan2(sy - c1y, sx - c1x),
      }
    }

    function arrowPath(x, y, angle, size) {
      const spread = Math.PI / 7
      const left = { x: x - size * Math.cos(angle - spread), y: y - size * Math.sin(angle - spread) }
      const right = { x: x - size * Math.cos(angle + spread), y: y - size * Math.sin(angle + spread) }
      return `M ${x} ${y} L ${left.x} ${left.y} L ${right.x} ${right.y} Z`
    }

    function edgeStyleOf(edge) {
      return {
        color: typeof edge.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(edge.color) ? edge.color : EDGE_DEFAULT.color,
        width: edge.width === 1 || edge.width === 2 || edge.width === 3 ? edge.width : EDGE_DEFAULT.width,
        arrow: edge.arrow === 'none' || edge.arrow === 'both' ? edge.arrow : 'end',
        curve: edge.curve === 'straight' ? 'straight' : 'curved',
        dashed: edge.dashed === true,
      }
    }

    function previewGeometry(from, point, anchor) {
      const fromSize = cardSize(from)
      const sx = anchor !== undefined && anchor !== null ? anchor.x : from.x + fromSize.w
      const sy = anchor !== undefined && anchor !== null ? anchor.y : from.y + fromSize.h / 2
      const dx = point.x - sx
      const dy = point.y - sy
      const bend = Math.max(36, Math.hypot(dx, dy) * 0.45)
      const horizontal = Math.abs(dx) >= Math.abs(dy)
      const c1x = sx + (horizontal ? (dx >= 0 ? bend : -bend) : dx * 0.1)
      const c1y = sy + (horizontal ? dy * 0.1 : (dy >= 0 ? bend : -bend))
      const c2x = point.x - (horizontal ? (dx >= 0 ? bend : -bend) : dx * 0.1)
      const c2y = point.y - (horizontal ? dy * 0.1 : (dy >= 0 ? bend : -bend))
      return `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${point.x} ${point.y}`
    }

    function IconBoard(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, className: props.className,
      },
      h('rect', { x: 3, y: 4, width: 8.5, height: 7, rx: 1.6 }),
      h('rect', { x: 12.5, y: 13, width: 8.5, height: 7, rx: 1.6 }),
      h('path', { d: 'M11.5 7.5h4.2a2 2 0 0 1 2 2V13' }),
      h('path', { d: 'M6 15.5v2.2a2 2 0 0 0 2 2h4.5' }))
    }

    function IconPlus(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        'aria-hidden': true,
      }, h('path', { d: 'M12 5v14M5 12h14' }))
    }

    function IconLink(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M9.5 14.5 14.5 9.5' }),
      h('path', { d: 'M7.2 16.8 5.8 18.2a3.9 3.9 0 0 1-5.5-5.5l3.4-3.4a3.9 3.9 0 0 1 5.5 0' }),
      h('path', { d: 'M16.8 7.2 18.2 5.8a3.9 3.9 0 0 1 5.5 5.5l-3.4 3.4a3.9 3.9 0 0 1-5.5 0' }))
    }

    function IconTrash(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M4 7h16' }),
      h('path', { d: 'M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7' }),
      h('path', { d: 'M6.5 7l.8 12.1A1.5 1.5 0 0 0 8.8 20.5h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7' }),
      h('path', { d: 'M10 11v5M14 11v5' }))
    }

    function IconClose(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        'aria-hidden': true,
      }, h('path', { d: 'M6 6l12 12M18 6 6 18' }))
    }

    function IconMinus(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        'aria-hidden': true,
      }, h('path', { d: 'M5 12h14' }))
    }

    function IconPanel(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('rect', { x: 4, y: 4, width: 16, height: 16, rx: 2 }),
      h('path', { d: 'M14 4v16' }))
    }

    function IconTarget(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15' }),
      h('circle', { cx: 12, cy: 12, r: 2.5 }))
    }

    function IconResize(props) {
      const size = props.size || 14
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M15 4h5v5' }),
      h('path', { d: 'M20 4 13.5 10.5' }),
      h('path', { d: 'M9 20H4v-5' }),
      h('path', { d: 'M4 20l6.5-6.5' }))
    }

    function IconArrow(props) {
      const size = props.size || 14
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M4 12h15M13 6l6 6-6 6' }))
    }

    function IconMore(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': true,
      },
      h('circle', { cx: 6, cy: 12, r: 1.6 }),
      h('circle', { cx: 12, cy: 12, r: 1.6 }),
      h('circle', { cx: 18, cy: 12, r: 1.6 }))
    }

    function IconHistory(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M3.5 12a8.5 8.5 0 1 0 2.4-5.9L3.5 8.5' }),
      h('path', { d: 'M3.5 4.5v4h4' }),
      h('path', { d: 'M12 7.5V12l3 2' }))
    }

    function IconDownload(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M12 3.5v11' }),
      h('path', { d: 'M7.5 10.5 12 15l4.5-4.5' }),
      h('path', { d: 'M4.5 19.5h15' }))
    }

    function IconTag(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M20 13.2 12.8 20a2 2 0 0 1-2.8 0L3 13V3h10l7 7.2a2 2 0 0 1 0 2.8Z' }),
      h('circle', { cx: 7.5, cy: 7.5, r: 1.1, fill: 'currentColor', stroke: 'none' }))
    }

    function IconSearch(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('circle', { cx: 11, cy: 11, r: 7 }),
      h('path', { d: 'm20 20-3.5-3.5' }))
    }

    function IconPlug(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M9 3v5M15 3v5' }),
      h('path', { d: 'M6 8h12v3a6 6 0 0 1-12 0V8Z' }),
      h('path', { d: 'M12 17v4' }))
    }

    function IconCopy(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('rect', { x: 9, y: 9, width: 11, height: 11, rx: 2 }),
      h('path', { d: 'M5 15V6a2 2 0 0 1 2-2h8' }))
    }

    function IconMic(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('rect', { x: 9, y: 3, width: 6, height: 11, rx: 3 }),
      h('path', { d: 'M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6' }))
    }

    function IconStop(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        'aria-hidden': true,
      }, h('rect', { x: 7, y: 7, width: 10, height: 10, rx: 2 }))
    }

    function IconUndo(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M9 7 4 12l5 5' }),
      h('path', { d: 'M4 12h9a6 6 0 0 1 6 6v1' }))
    }

    function IconChevronsRight(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'm6 5 7 7-7 7' }),
      h('path', { d: 'm13 5 7 7-7 7' }))
    }

    function IconShapes(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('rect', { x: 3.5, y: 4, width: 8, height: 6.5, rx: 1.2 }),
      h('circle', { cx: 16.2, cy: 16.4, r: 4.1 }),
      h('path', { d: 'M8.2 20.2 12.4 13l4.2 7.2z' }))
    }

    function ShapeGlyph(props) {
      const size = props.size || 18
      const shape = props.shape || 'rect'
      const common = {
        width: size, height: size, viewBox: '0 0 24 24',
        fill: props.active ? 'currentColor' : 'none',
        stroke: 'currentColor', strokeWidth: props.active ? 1.2 : 1.6, strokeLinejoin: 'round',
        'aria-hidden': true, className: props.className,
      }
      if (shape === 'ellipse') return h('svg', common, h('circle', { cx: 12, cy: 12, r: 7.2 }))
      if (shape === 'triangle') return h('svg', common, h('path', { d: 'M12 4.5 20.5 19.5h-17z' }))
      if (shape === 'square') return h('svg', common, h('rect', { x: 5.2, y: 5.2, width: 13.6, height: 13.6, rx: 1.6 }))
      return h('svg', common, h('rect', { x: 3.5, y: 6.5, width: 17, height: 11, rx: 1.6 }))
    }

    function FigureGlyph(props) {
      const size = props.size || 18
      const common = {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      }
      if (props.template === 'matrix-2') {
        return h('svg', common,
          h('rect', { x: 4, y: 4, width: 16, height: 16, rx: 1.4 }),
          h('path', { d: 'M12 4v16M4 12h16' }))
      }
      if (props.template === 'pyramid-3' || props.template === 'pyramid-4') {
        const cuts = props.template === 'pyramid-4' ? [8.2, 11.8, 15.4] : [9.6, 14.4]
        const halfAt = (y) => 1.4 + ((y - 4.2) / 15.8) * 7.2
        return h('svg', common,
          h('path', { d: 'M12 4.2 20.6 20H3.4Z' }),
          cuts.map((y) => h('path', { key: y, d: `M${12 - halfAt(y)} ${y}h${halfAt(y) * 2}` })))
      }
      if (props.template === 'triangle') {
        return h('svg', common, h('path', { d: 'M12 4.5 20 19.5H4Z' }), h('path', { d: 'M8 19.5 12 12l4 7.5' }))
      }
      return h('svg', common,
        h('circle', { cx: 6.5, cy: 12, r: 2.1 }),
        h('path', { d: 'M8.6 12h3.2' }),
        h('path', { d: 'M11.8 6.5v11' }),
        h('circle', { cx: 17.2, cy: 6.5, r: 1.7 }),
        h('circle', { cx: 17.2, cy: 12, r: 1.7 }),
        h('circle', { cx: 17.2, cy: 17.5, r: 1.7 }))
    }

    function DrawGlyph(props) {
      const size = props.size || 18
      const common = {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      }
      if (props.tool === 'select') return h('svg', common, h('path', { d: 'M6 4.5 6 18.5 10 14.5 14.5 20 17 18.5 12.5 13 18 13Z' }))
      if (props.tool === 'line') return h('svg', common, h('path', { d: 'M5 17 19 7' }))
      if (props.tool === 'arrow') return h('svg', common, h('path', { d: 'M5 17 18 8' }), h('path', { d: 'm13.5 7.5 5 1-1 5' }))
      if (props.tool === 'rect') return h('svg', common, h('rect', { x: 4.5, y: 6.5, width: 15, height: 11, rx: 2 }))
      if (props.tool === 'ellipse') return h('svg', common, h('circle', { cx: 12, cy: 12, r: 6.5 }))
      if (props.tool === 'eraser') return h('svg', common, h('path', { d: 'm14 6 4 4-7.5 7.5H8L4 14Z' }), h('path', { d: 'M8 17.5h11' }))
      if (props.tool === 'marker') return h('svg', common, h('path', { d: 'M7 16.5 16.5 7l2 2L9 18.5H7v-2Z' }), h('path', { d: 'M8.2 15.2 15.3 8.1' }), h('path', { d: 'M5 20.5h14' }))
      return h('svg', common, h('path', { d: 'M14.5 5.5 18.5 9.5 9 19H5v-4Z' }), h('path', { d: 'm12.5 7.5 4 4' }))
    }

    function IconNote(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M6 4.5h9.5L19 8v11.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-13A2 2 0 0 1 7 4.5Z' }),
      h('path', { d: 'M15 4.8V8h3.2M9 12h6M9 15.5h4.5' }))
    }

    function IconBack(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      }, h('path', { d: 'M19 12H5M11 6l-6 6 6 6' }))
    }

    /** 微信读书官网应用图标。 */
    function LogoWeread(props) {
      const size = props.size || 56
      const id = 'inkboard-weread-' + size
      return h('svg', {
        width: size, height: size, viewBox: '0 0 150 150', 'aria-hidden': true,
      },
      h('rect', { width: 150, height: 150, rx: 32, fill: '#34A7FF' }),
      h('path', {
        fillRule: 'evenodd',
        fill: '#F3FAFF',
        d: 'M120.659 80.3122C118.959 80.3122 117.581 78.9211 117.581 77.2047C117.581 75.4893 118.959 74.0972 120.659 74.0972C122.359 74.0972 123.737 75.4893 123.737 77.2047C123.737 78.9211 122.359 80.3122 120.659 80.3122M105.265 80.3122C103.564 80.3122 102.187 78.9211 102.187 77.2047C102.187 75.4893 103.564 74.0972 105.265 74.0972C106.966 74.0972 108.344 75.4893 108.344 77.2047C108.344 78.9211 106.966 80.3122 105.265 80.3122M112.962 64C100.21 64 89.8718 72.6932 89.8718 83.4188C89.8718 89.295 92.988 94.5491 97.8927 98.1088C98.4176 98.4897 98.6729 99.1437 98.5045 99.7749L97.3958 103.952C97.2193 104.62 97.9307 105.171 98.5244 104.825L103.49 101.932C104.041 101.611 104.691 101.549 105.302 101.73C107.7 102.443 110.274 102.839 112.962 102.839C125.715 102.839 136.053 94.1444 136.053 83.4188C136.053 72.6932 125.715 64 112.962 64Z',
      }),
      h('path', {
        fill: 'url(#' + id + ')',
        d: 'M37 118C22 118 0 118 0 118V150L150 150V118C150 118 127.5 118 113 118C103 118 88.7434 117.457 80 126C78.3879 127.575 77.1044 129.688 75.9154 132.078C75.5053 132.902 75.3002 133.314 74.991 133.315C74.6817 133.315 74.4767 132.906 74.0666 132.087C72.8838 129.724 71.6257 127.538 70 126C61.4621 117.924 47 118 37 118Z',
      }),
      h('defs', null,
        h('linearGradient', {
          id, x1: '150', y1: '150', x2: '150', y2: '118', gradientUnits: 'userSpaceOnUse',
        },
        h('stop', { stopColor: '#E8EFF4' }),
        h('stop', { offset: '1', stopColor: '#EDF4FB' }))))
    }

    /** 得到大脑官网应用图标。 */
    function LogoGetnote(props) {
      const size = props.size || 56
      return h('img', {
        className: 'dsh-inkboard-source-logo',
        width: size,
        height: size,
        alt: '',
        src: GETNOTE_MARK,
      })
    }

    /** Obsidian 官网标志。 */
    function LogoGithub(props) {
      const size = props.size || 56
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true,
      },
      h('path', {
        fill: '#24292f',
        d: 'M12 2C6.48 2 2 6.58 2 12.26c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.48 0-.24-.01-.87-.01-1.7-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.9 1.57 2.36 1.12 2.94.86.09-.67.35-1.12.63-1.38-2.22-.26-4.55-1.14-4.55-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.27 2.75 1.05a9.3 9.3 0 0 1 5 0c1.91-1.32 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.8-4.57 5.06.36.32.68.94.68 1.9 0 1.38-.01 2.49-.01 2.83 0 .26.18.58.69.48A10.04 10.04 0 0 0 22 12.26C22 6.58 17.52 2 12 2z',
      }))
    }

    function LogoObsidian(props) {
      const size = props.size || 56
      return h('svg', {
        width: size, height: size, viewBox: '0 0 512 512', 'aria-hidden': true,
      },
      h('path', {
        fill: '#6c31e3',
        d: 'M382.3 475.6c-3.1 23.4-26 41.6-48.7 35.3-32.4-8.9-69.9-22.8-103.6-25.4l-51.7-4a34 34 0 0 1-22-10.2l-89-91.7a34 34 0 0 1-6.7-37.7s55-121 57.1-127.3c2-6.3 9.6-61.2 14-90.6 1.2-7.9 5-15 11-20.3L248 8.9a34.1 34.1 0 0 1 49.6 4.3L386 125.6a37 37 0 0 1 7.6 22.4c0 21.3 1.8 65 13.6 93.2 11.5 27.3 32.5 57 43.5 71.5a17.3 17.3 0 0 1 1.3 19.2 1494 1494 0 0 1-44.8 70.6c-15 22.3-21.9 49.9-25 73.1z',
      }))
    }

    function IconBook(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M3.5 5.6c2.7-1 5.2-.7 8.5 1.2v12c-3.3-1.9-5.8-2.2-8.5-1.2z' }),
      h('path', { d: 'M20.5 5.6c-2.7-1-5.2-.7-8.5 1.2v12c3.3-1.9 5.8-2.2 8.5-1.2z' }))
    }

    function IconImport(props) {
      const size = props.size || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M12 3.5v10.5M8.5 10.5 12 14l3.5-3.5' }),
      h('path', { d: 'M5 20h14' }))
    }

    function IconCurve(props) {
      const size = props.size || 14
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        'aria-hidden': true,
      }, h('path', { d: 'M4 18C7 7 17 17 20 6' }))
    }

    function IconStraight(props) {
      const size = props.size || 14
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        'aria-hidden': true,
      }, h('path', { d: 'M4 19 20 5' }))
    }

    function IconDashed(props) {
      const size = props.size || 14
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M4 12h4M10 12h4M16 12h4' }))
    }

    function TabTitle(props) {
      const t = props.t
      return h('span', { className: 'dsh-inkboard-tab-title' },
        h(IconBoard, { size: 15 }),
        h('span', { className: 'dsh-inkboard-tab-title-text' }, t('title')))
    }

    function HeaderEntry(props) {
      const t = props.t
      return h('button', {
        type: 'button',
        className: 'dsh-inkboard-header-entry',
        title: t('entryHint'),
        'aria-label': t('entryHint'),
        onClick: props.onOpen,
      },
      h(IconBoard, { size: 15 }),
      h('span', { className: 'dsh-inkboard-header-entry-label' }, t('entry')))
    }

    function PanelIcon(props) {
      return h('span', {
        className: 'dsh-inkboard-panel-icon' + (props.active ? ' is-active' : ''),
      }, h(IconBoard, { size: props.size || 20 }))
    }

    const imageObjectUrls = new Map()

    function CardImage(props) {
      const id = props.id
      const [src, setSrc] = useState(() => imageObjectUrls.get(id) || '')
      useEffect(() => {
        const cached = imageObjectUrls.get(id)
        if (cached) {
          setSrc(cached)
          return undefined
        }
        if (!IMAGE_ID.test(id)) return undefined
        let alive = true
        fetch(`${IMAGE_API}/${id}`)
          .then((response) => (response.ok ? response.blob() : null))
          .then((blob) => {
            if (!alive || blob === null || blob.size === 0) return
            const objectUrl = URL.createObjectURL(blob)
            imageObjectUrls.set(id, objectUrl)
            setSrc(objectUrl)
          })
          .catch(() => {})
        return () => { alive = false }
      }, [id])
      if (src === '') return null
      return h('img', {
        className: props.thumb ? 'dsh-inkboard-image-thumb-img' : 'dsh-inkboard-card-image',
        src,
        alt: '',
        draggable: false,
        style: props.thumb
          ? { display: 'block', position: 'static', width: '100%', height: '100%', objectFit: 'cover' }
          : (props.ratio ? { aspectRatio: props.ratio } : undefined),
      })
    }

    const workBus = {
      on: false,
      flush: null,
      frame: null,
      picture: null,
      external: false,
      listeners: new Set(),
      set(value) {
        this.on = value
        for (const fn of this.listeners) fn()
      },
      subscribe(fn) {
        this.listeners.add(fn)
        return () => this.listeners.delete(fn)
      },
    }

    function copyWorkStyles(pip) {
      const doc = pip.document
      doc.title = '智慧白板'
      const chunks = []
      for (const sheet of document.styleSheets) {
        try {
          const css = [...sheet.cssRules].map((rule) => rule.cssText).join('\n')
          if (css) chunks.push(css)
        } catch (_) {}
      }
      const style = doc.createElement('style')
      style.textContent = chunks.join('\n')
      doc.head.appendChild(style)
      for (const attr of document.documentElement.attributes) {
        if (attr.name === 'class' || attr.name === 'style' || attr.name.startsWith('data-')) {
          doc.documentElement.setAttribute(attr.name, attr.value)
        }
      }
      const computed = getComputedStyle(document.documentElement)
      for (let index = 0; index < computed.length; index += 1) {
        const name = computed[index]
        if (!name.startsWith('--')) continue
        doc.documentElement.style.setProperty(name, computed.getPropertyValue(name))
      }
      doc.documentElement.style.height = '100%'
      doc.body.style.margin = '0'
      doc.body.style.height = '100%'
      doc.body.style.overflow = 'hidden'
    }

    function workInDesktopShell() {
      try {
        if (location.protocol === 'dsh-app:') return true
        return /\bElectron\//.test(navigator.userAgent || '')
      } catch (_) {
        return false
      }
    }

    function showWorkNote(text) {
      const note = document.createElement('div')
      note.textContent = text
      note.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:80;max-width:340px;padding:8px 12px;border-radius:8px;background:#1f1f1d;color:#f7f6f2;font-size:12px;line-height:1.45;box-shadow:0 10px 28px rgba(0,0,0,.24);'
      document.body.appendChild(note)
      window.setTimeout(() => note.remove(), Math.max(5200, text.length * 90))
    }

    function openWorkPicture() {
      const api = window.documentPictureInPicture
      if (api === undefined || api === null || typeof api.requestWindow !== 'function') return Promise.resolve(null)
      if (workBus.picture !== null && workBus.picture.closed !== true) {
        try { workBus.picture.focus() } catch (_) {}
        return Promise.resolve(workBus.picture)
      }
      const width = Math.min(1200, Math.max(720, window.screen.availWidth - 80))
      const height = Math.min(860, Math.max(520, window.screen.availHeight - 80))
      let settled = false
      const asked = api.requestWindow({ width, height }).then((pip) => {
        if (settled) {
          try { pip.close() } catch (_) {}
          return null
        }
        settled = true
        copyWorkStyles(pip)
        return pip
      }).catch(() => null)
      const timeout = new Promise((resolve) => {
        window.setTimeout(() => {
          if (!settled) settled = true
          resolve(null)
        }, 3000)
      })
      return Promise.race([asked, timeout])
    }

    function mountWorkPicture(pip, t, onClose) {
      let createRoot
      try {
        createRoot = require('react-dom/client').createRoot
      } catch (_) {
        try { pip.close() } catch (_) {}
        return false
      }
      const doc = pip.document
      const bar = doc.createElement('div')
      bar.style.cssText = 'display:flex;align-items:center;gap:8px;height:36px;padding:0 8px 0 12px;border-bottom:1px solid rgba(0,0,0,.08);background:#f7f6f2;color:#1f1f1d;font:650 12px/1 sans-serif;flex:none;'
      const title = doc.createElement('span')
      title.textContent = t('title')
      const mode = doc.createElement('span')
      mode.textContent = t('workMode')
      mode.style.cssText = 'color:#6b655c;font-weight:500;'
      const spacer = doc.createElement('span')
      spacer.style.flex = '1 1 auto'
      const fold = doc.createElement('button')
      fold.type = 'button'
      fold.textContent = t('workFold')
      fold.title = t('workFoldHint')
      fold.style.cssText = 'border:1px solid rgba(0,0,0,.12);border-radius:8px;background:#fff;padding:4px 10px;font:inherit;cursor:pointer;'
      bar.append(title, mode, spacer, fold)
      const host = doc.createElement('div')
      host.style.cssText = 'flex:1 1 auto;min-height:0;display:flex;flex-direction:column;height:calc(100% - 36px);'
      doc.body.style.display = 'flex'
      doc.body.style.flexDirection = 'column'
      doc.body.append(bar, host)
      const root = createRoot(host)
      let closed = false
      const finish = () => {
        if (closed) return
        closed = true
        workBus.picture = null
        workBus.external = false
        try { root.unmount() } catch (_) {}
        onClose()
      }
      const leave = async () => {
        try {
          if (typeof workBus.flush === 'function') await workBus.flush()
        } catch (_) {}
        try { pip.close() } catch (_) {}
        finish()
      }
      fold.addEventListener('click', () => { void leave() })
      pip.addEventListener('pagehide', () => { void leave() }, { once: true })
      root.render(h(WhiteboardTab, { t, workWindow: true, onLeaveWork: () => { void leave() } }))
      workBus.picture = pip
      workBus.external = true
      return true
    }

    function useWorkMode() {
      const [on, setOn] = useState(workBus.on)
      useEffect(() => workBus.subscribe(() => setOn(workBus.on)), [])
      return on
    }

    function defaultWorkFrame() {
      const width = Math.min(760, Math.max(480, Math.round(window.innerWidth * 0.46)))
      const height = Math.min(820, Math.max(420, window.innerHeight - 80))
      return {
        x: Math.max(16, window.innerWidth - width - 20),
        y: 48,
        w: width,
        h: height,
      }
    }

    function clampWorkFrame(next) {
      const w = Math.min(Math.max(420, next.w), Math.max(420, window.innerWidth - 16))
      const h = Math.min(Math.max(320, next.h), Math.max(320, window.innerHeight - 16))
      const x = Math.min(Math.max(16 - w + 140, next.x), window.innerWidth - 96)
      const y = Math.min(Math.max(8, next.y), Math.max(8, window.innerHeight - 44))
      return { x, y, w, h }
    }

    function MainPage(props) {
      const working = useWorkMode()
      if (working) return null
      return h('div', { className: 'dsh-inkboard-page' },
        h(WhiteboardTab, { ...props, onEnterWork: props.onEnterWork }))
    }

    function WorkWindow(props) {
      const t = props.t
      const working = useWorkMode()
      const nodeRef = useRef(null)
      const frameRef = useRef(workBus.frame || defaultWorkFrame())
      useEffect(() => {
        const info = props.panelInfo
        if (!working || info === null || info === undefined || typeof info.subscribe !== 'function') return undefined
        return info.subscribe(() => {
          if (!workBus.on) return
          const snap = info.getSnapshot()
          if (snap === null || snap === undefined || snap.activePanelId !== PANEL_ID) return
          void (async () => {
            try {
              if (typeof workBus.flush === 'function') await workBus.flush()
            } catch (_) {}
            if (workBus.picture !== null && typeof workBus.picture.close === 'function') {
              try { workBus.picture.close() } catch (_) {}
            }
            workBus.external = false
            workBus.set(false)
          })()
        })
      }, [working, props.panelInfo])
      if (!working || workBus.external) return null
      const frame = frameRef.current
      const paint = (next) => {
        const clamped = clampWorkFrame(next)
        frameRef.current = clamped
        workBus.frame = clamped
        const node = nodeRef.current
        if (node === null) return
        node.style.left = `${clamped.x}px`
        node.style.top = `${clamped.y}px`
        node.style.width = `${clamped.w}px`
        node.style.height = `${clamped.h}px`
      }
      const dragFrom = (event, mode) => {
        if (event.button !== 0) return
        event.preventDefault()
        event.stopPropagation()
        const start = frameRef.current
        const originX = event.clientX
        const originY = event.clientY
        const target = event.currentTarget
        if (typeof target.setPointerCapture === 'function') target.setPointerCapture(event.pointerId)
        const move = (ev) => {
          const dx = ev.clientX - originX
          const dy = ev.clientY - originY
          paint(mode === 'resize'
            ? { ...start, w: start.w + dx, h: start.h + dy }
            : { ...start, x: start.x + dx, y: start.y + dy })
        }
        const up = (ev) => {
          target.removeEventListener('pointermove', move)
          target.removeEventListener('pointerup', up)
          target.removeEventListener('pointercancel', up)
          if (typeof target.releasePointerCapture === 'function') {
            try { target.releasePointerCapture(ev.pointerId) } catch (_) {}
          }
        }
        target.addEventListener('pointermove', move)
        target.addEventListener('pointerup', up)
        target.addEventListener('pointercancel', up)
      }
      const fold = () => {
        void (async () => {
          try {
            if (typeof workBus.flush === 'function') await workBus.flush()
          } catch (_) {}
          workBus.set(false)
          props.onReturn()
        })()
      }
      return h('div', {
        ref: nodeRef,
        className: 'dsh-inkboard-work',
        style: { left: `${frame.x}px`, top: `${frame.y}px`, width: `${frame.w}px`, height: `${frame.h}px` },
      },
      h('div', {
        className: 'dsh-inkboard-work-bar',
        onPointerDown: (event) => dragFrom(event, 'move'),
      },
      h('span', { className: 'dsh-inkboard-work-title' }, t('workMode')),
      h('button', {
        type: 'button',
        className: 'dsh-inkboard-btn',
        title: t('workFoldHint'),
        onPointerDown: (event) => event.stopPropagation(),
        onClick: fold,
      }, t('workFold'))),
      h('div', { className: 'dsh-inkboard-work-body' },
        h(WhiteboardTab, { t, workWindow: true })),
      h('div', {
        className: 'dsh-inkboard-work-resize',
        onPointerDown: (event) => dragFrom(event, 'resize'),
      }))
    }

    function WhiteboardTab(props) {
      const t = props.t
      const [doc, setDoc] = useState(null)
      const [ready, setReady] = useState(false)
      const [saveState, setSaveState] = useState('loading')
      const [selectedCardId, setSelectedCardId] = useState(null)
      const [selectedIds, setSelectedIds] = useState([])
      const [selectedGroupId, setSelectedGroupId] = useState(null)
      const [groupEditId, setGroupEditId] = useState(null)
      const [selectedEdgeId, setSelectedEdgeId] = useState(null)
      const [mode, setMode] = useState('select')
      const [drawOn, setDrawOn] = useState(false)
      const [drawTool, setDrawTool] = useState('pen')
      const [shapeTool, setShapeTool] = useState('')
      const [presentOn, setPresentOn] = useState(false)
      const [presentTool, setPresentTool] = useState('marker')
      const [presentStrokes, setPresentStrokes] = useState([])
      const [livePresentStroke, setLivePresentStroke] = useState(null)
      const [selectedStrokeId, setSelectedStrokeId] = useState(null)
      const [liveStroke, setLiveStroke] = useState(null)
      const [strokeEdit, setStrokeEdit] = useState(null)
      const [linkFrom, setLinkFrom] = useState(null)
      const [connectHint, setConnectHint] = useState('')
      const [draggingId, setDraggingId] = useState(null)
      const [dragGuides, setDragGuides] = useState([])
      const [resizingId, setResizingId] = useState(null)
      const [panning, setPanning] = useState(false)
      const [marquee, setMarquee] = useState(null)
      const [exportOpen, setExportOpen] = useState(false)
      const [moreOpen, setMoreOpen] = useState(false)
      const [createOpen, setCreateOpen] = useState(false)
      const [searchOpen, setSearchOpen] = useState(false)
      const [searchQuery, setSearchQuery] = useState('')
      const [searchPick, setSearchPick] = useState([])
      const searchInputRef = useRef(null)
      const [ontologyOpen, setOntologyOpen] = useState(false)
      const [tidyOn, setTidyOn] = useState(false)
      const [tidyMode, setTidyMode] = useState('')
      const [layoutMarked, setLayoutMarked] = useState('')
      const layoutSnapshotsRef = useRef(new Map())
      const [exportBusy, setExportBusy] = useState('')
      const [exportError, setExportError] = useState(false)
      const [exportAnchor, setExportAnchor] = useState(null)
      const [exportImages, setExportImages] = useState(false)
      const [obsidianVaults, setObsidianVaults] = useState(null)
      const [obsidianVault, setObsidianVault] = useState('')
      const [obsidianFolder, setObsidianFolder] = useState('Inkboard')
      const [obsidianBusy, setObsidianBusy] = useState(false)
      const [sourcesOpen, setSourcesOpen] = useState(false)
      const [tagsOpen, setTagsOpen] = useState(false)
      const [libraryOpen, setLibraryOpen] = useState(false)
      const [libraryQuery, setLibraryQuery] = useState('')
      const [libraryTab, setLibraryTab] = useState('card')
      const [tagFilter, setTagFilter] = useState('')
      const [tagMark, setTagMark] = useState('')
      const [tagPicker, setTagPicker] = useState(null)
      const [tagDraft, setTagDraft] = useState('')
      const [sourcesStatus, setSourcesStatus] = useState(null)
      const [sourcesExpanded, setSourcesExpanded] = useState('')
      const [wereadKeyDraft, setWereadKeyDraft] = useState('')
      const [wereadBusy, setWereadBusy] = useState('')
      const [wereadError, setWereadError] = useState('')
      const [wereadBooks, setWereadBooks] = useState(null)
      const [wereadSelected, setWereadSelected] = useState([])
      const [wereadBoxId, setWereadBoxId] = useState(null)
      const [wereadQuery, setWereadQuery] = useState('')
      const [pullHighlights, setPullHighlights] = useState(true)
      const [wereadSetupOpen, setWereadSetupOpen] = useState(null)
      const [pullThoughts, setPullThoughts] = useState(true)
      const [pullPopular, setPullPopular] = useState(false)
      const [pullReviews, setPullReviews] = useState(false)
      const [shelfTab, setShelfTab] = useState('new')
      const [getnoteClientDraft, setGetnoteClientDraft] = useState('')
      const [getnoteKeyDraft, setGetnoteKeyDraft] = useState('')
      const [getnoteBusy, setGetnoteBusy] = useState('')
      const [getnoteError, setGetnoteError] = useState('')
      const [getnoteTopics, setGetnoteTopics] = useState(null)
      const [getnotePage, setGetnotePage] = useState(1)
      const [getnoteMore, setGetnoteMore] = useState(false)
      const [getnoteSelected, setGetnoteSelected] = useState([])
      const [getnoteOpen, setGetnoteOpen] = useState(null)
      const [getnoteNotes, setGetnoteNotes] = useState(null)
      const [getnoteNotePage, setGetnoteNotePage] = useState(1)
      const [getnoteNoteMore, setGetnoteNoteMore] = useState(false)
      const [getnoteNotePick, setGetnoteNotePick] = useState([])
      const [getnoteBoxId, setGetnoteBoxId] = useState(null)
      const [getnoteTab, setGetnoteTab] = useState('new')
      const [getnoteSetupOpen, setGetnoteSetupOpen] = useState(null)
      const [githubTokenDraft, setGithubTokenDraft] = useState('')
      const [githubBusy, setGithubBusy] = useState('')
      const [githubError, setGithubError] = useState('')
      const [githubRepos, setGithubRepos] = useState(null)
      const [githubSelected, setGithubSelected] = useState([])
      const [githubTab, setGithubTab] = useState('new')
      const [githubSetupOpen, setGithubSetupOpen] = useState(null)
      const [copiedHint, setCopiedHint] = useState('')
      const [editingCardId, setEditingCardId] = useState(null)
      const [inlineFocus, setInlineFocus] = useState(null)
      const [detailsOpen, setDetailsOpen] = useState(false)
      const [editingDraft, setEditingDraft] = useState('')
      const [menu, setMenu] = useState(null)
      const [dropBoxId, setDropBoxId] = useState(null)

      const [selectedFigureId, setSelectedFigureId] = useState(null)
      const [reusePrompt, setReusePrompt] = useState(null)
      const [decomposeOpen, setDecomposeOpen] = useState(false)
      const [decomposeText, setDecomposeText] = useState('')
      const [decomposeDraft, setDecomposeDraft] = useState(null)
      const [decomposeBusy, setDecomposeBusy] = useState(false)
      const [modelReady, setModelReady] = useState(null)
      const [questionDropId, setQuestionDropId] = useState(null)
      const [questionsOpen, setQuestionsOpen] = useState(() => {
        try {
          return localStorage.getItem('dsh.inkboard.questions.v1') === '1'
        } catch (_) {
          return false
        }
      })
      const questionDragRef = useRef('')
      const [linkPreview, setLinkPreview] = useState(null)
      const [inspectorWide, setInspectorWide] = useState(false)
      const [mention, setMention] = useState(null)
      const [extractGhost, setExtractGhost] = useState(null)
      const extractRef = useRef(null)
      const [mentionActive, setMentionActive] = useState(0)
      const [importOpen, setImportOpen] = useState(false)
      const [importLoading, setImportLoading] = useState(false)
      const [importBoards, setImportBoards] = useState([])
      const [importQuery, setImportQuery] = useState('')
      const [importSelected, setImportSelected] = useState([])
      const [importBusy, setImportBusy] = useState(false)
      const [importError, setImportError] = useState('')
      const [notice, setNotice] = useState('')
      const [changelogOpen, setChangelogOpen] = useState(false)
      const [changelogTab, setChangelogTab] = useState('done')
      const [assistantOpen, setAssistantOpen] = useState(false)
      const [assistantText, setAssistantText] = useState('')
      const [assistantBusy, setAssistantBusy] = useState(false)
      const [assistantReply, setAssistantReply] = useState('')
      const [assistantError, setAssistantError] = useState('')
      const [assistantUndo, setAssistantUndo] = useState(null)
      const [speechCatalog, setSpeechCatalog] = useState(null)
      const [speechLoading, setSpeechLoading] = useState(false)
      const [speechError, setSpeechError] = useState('')
      const [speechPreparing, setSpeechPreparing] = useState(false)
      const [recording, setRecording] = useState(false)
      const [recordingSeconds, setRecordingSeconds] = useState(0)
      const [transcribing, setTranscribing] = useState(false)
      const [titleEditId, setTitleEditId] = useState(null)
      const [titleDraft, setTitleDraft] = useState('')
      const rootRef = useRef(null)
      const pasteTargetRef = useRef('')
      const pasteKindRef = useRef('')
      const boardArmedRef = useRef(false)
      const pasteHandledRef = useRef(0)
      const recordingRef = useRef(null)
      const recordingTimerRef = useRef(null)
      const titleEditRef = useRef(null)
      const canvasRef = useRef(null)
      const viewRef = useRef(null)
      const worldRef = useRef(null)
      const dragRef = useRef(null)
      const groupDragRef = useRef(null)
      const spaceHeldRef = useRef(false)
      const [spaceHeld, setSpaceHeld] = useState(false)
      const figureDragRef = useRef(null)
      const figureResizeRef = useRef(null)
      const resizeRef = useRef(null)
      const panRef = useRef(null)
      const marqueeRef = useRef(null)
      const drawRef = useRef(null)
      const presentDrawRef = useRef(null)
      const linkDragRef = useRef(null)
      const saveTimer = useRef(null)
      const pendingRef = useRef(null)
      const titleRef = useRef(null)
      const inlineEditorRef = useRef(null)
      const imageInputRef = useRef(null)

      const board = doc === null
        ? null
        : (doc.boards.find((item) => item.id === doc.activeBoardId) || doc.boards[0])
      const isRoot = doc !== null && board !== null && board.id === doc.rootId
      const view = board === null ? { x: 0, y: 0, zoom: 1 } : board.view
      viewRef.current = view
      const selectedCard = board === null ? null : board.cards.find((card) => card.id === selectedCardId) || null
      const selectedEdge = board === null ? null : board.edges.find((edge) => edge.id === selectedEdgeId) || null
      const importFiltered = importQuery.trim() === ''
        ? importBoards
        : importBoards.filter((item) => item.name.toLowerCase().includes(importQuery.trim().toLowerCase()))
      const speechProviders = Array.isArray(speechCatalog?.providers) ? speechCatalog.providers : []
      const speechProvider = speechProviders.find((item) => item.id === speechCatalog?.selection?.providerId)
        ?? speechProviders[0]
        ?? null
      const speechPhase = speechProvider === null ? 'unavailable' : (speechProvider.preparation?.phase ?? 'ready')
      const speechReady = speechPhase === 'ready' || speechPhase === 'standby'
      const speechPercent = speechPhase === 'downloading'
        && Number.isFinite(speechProvider?.preparation?.totalBytes)
        && speechProvider.preparation.totalBytes > 0
        ? Math.min(100, Math.round(speechProvider.preparation.completedBytes
          / speechProvider.preparation.totalBytes * 100))
        : null

      useEffect(() => {
        let alive = true
        fetch(ASSISTANT_API, { method: 'GET', headers: { accept: 'application/json' }, cache: 'no-store' })
          .then((response) => response.ok ? response.json() : null)
          .then((payload) => { if (alive) setModelReady(payload?.model === true) })
          .catch(() => { if (alive) setModelReady(false) })
        return () => { alive = false }
      }, [])

      useEffect(() => {
        if (editingCardId === null) return
        const element = inlineEditorRef.current
        if (element === null) return
        element.focus()
        const lines = element.value.split('\n')
        let start = element.value.length
        let end = start
        if (inlineFocus !== null && inlineFocus.field === 'title') {
          start = 0
          end = (lines[0] || '').length
        } else if (inlineFocus !== null && inlineFocus.field === 'body') {
          const index = Math.max(0, inlineFocus.line || 0) + 1
          start = 0
          for (let i = 0; i < index && i < lines.length; i += 1) start += lines[i].length + 1
          end = Math.min(element.value.length, start + (lines[index] || '').length)
        }
        try { element.setSelectionRange(start, end) } catch (_) {}
      }, [editingCardId, inlineFocus])



      useEffect(() => {
        let alive = true
        const load = async () => {
          let remote = null
          let local = null
          try {
            const response = await fetch(API, { method: 'GET', headers: { accept: 'application/json' }, cache: 'no-store' })
            if (response.ok) remote = normalizeDoc(await response.json())
          } catch (_) {
            remote = null
          }
          try {
            local = normalizeDoc(JSON.parse(localStorage.getItem(STORE_KEY) || 'null'))
          } catch (_) {
            local = null
          }
          if (!alive) return
          const chosen = pickStoredDoc(remote, local) || normalizeDoc(createSeed())
          setDoc(chosen)
          setReady(true)
          setSaveState(remote !== null ? 'saved' : 'local')
        }
        load()
        return () => { alive = false }
      }, [])

      useEffect(() => {
        if (!ready || doc === null) return undefined
        const snapshot = { ...doc, updatedAt: Date.now() }
        pendingRef.current = snapshot
        try {
          localStorage.setItem(STORE_KEY, JSON.stringify(snapshot))
        } catch (_) {
          // Storage can be unavailable in private modes; the Host copy still saves.
        }
        setSaveState('saving')
        if (saveTimer.current !== null) clearTimeout(saveTimer.current)
        saveTimer.current = setTimeout(async () => {
          try {
            const response = await fetch(API, {
              method: 'PUT',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(snapshot),
            })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            setSaveState('saved')
          } catch (_) {
            setSaveState('local')
          }
        }, 450)
        return () => {
          if (saveTimer.current !== null) clearTimeout(saveTimer.current)
        }
      }, [doc, ready])

      useEffect(() => () => {
        if (saveTimer.current !== null) clearTimeout(saveTimer.current)
        const pending = pendingRef.current
        if (pending === null) return
        try {
          fetch(API, {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(pending),
            keepalive: true,
          }).catch(() => {})
        } catch (_) {
          // A closed page cannot guarantee the flush; the localStorage mirror remains.
        }
      }, [])

      const updateBoard = useCallback((mutate) => {
        setDoc((previous) => {
          if (previous === null) return previous
          const active = previous.activeBoardId
          let changed = false
          const boards = previous.boards.map((item) => {
            if (item.id !== active) return item
            const next = mutate(item)
            if (next !== item) changed = true
            return next
          })
          return changed ? { ...previous, boards } : previous
        })
      }, [])

      const allTags = useCallback(() => {
        const groups = doc === null || !Array.isArray(doc.tagGroups) ? [] : doc.tagGroups
        return groups.flatMap((group) => (group.tags || []).map((tag) => ({ ...tag, groupName: group.name })))
      }, [doc])

      const createTag = useCallback((name, groupId = '') => {
        const clean = String(name || '').trim().slice(0, 40)
        if (clean === '') return null
        let created = null
        setDoc((previous) => {
          if (previous === null) return previous
          const groups = Array.isArray(previous.tagGroups) ? previous.tagGroups.map((group) => ({ ...group, tags: [...(group.tags || [])] })) : []
          const existing = groups.flatMap((group) => group.tags).find((tag) => tag.name.toLocaleLowerCase() === clean.toLocaleLowerCase())
          if (existing !== undefined) {
            created = existing
            return previous
          }
          created = { id: uid('tag'), name: clean, groupId: '' }
          const target = groups.find((group) => group.id === groupId && group.id !== '')
          if (target === undefined) {
            const loose = groups.find((group) => group.id === '')
            if (loose === undefined) groups.push({ id: '', name: '', tags: [created] })
            else loose.tags.push(created)
          } else {
            created.groupId = target.id
            target.tags.push(created)
          }
          return { ...previous, tagGroups: groups }
        })
        return created
      }, [])

      const createTagGroup = useCallback((name) => {
        const clean = String(name || '').trim().slice(0, 40)
        if (clean === '') return
        setDoc((previous) => {
          if (previous === null) return previous
          const groups = Array.isArray(previous.tagGroups) ? [...previous.tagGroups] : []
          if (groups.some((group) => group.name === clean)) return previous
          return { ...previous, tagGroups: [...groups, { id: uid('tg'), name: clean, tags: [] }] }
        })
      }, [])

      const renameTag = useCallback((id, name) => {
        const clean = String(name || '').trim().slice(0, 40)
        if (clean === '') return
        setDoc((previous) => {
          if (previous === null) return previous
          return {
            ...previous,
            tagGroups: (previous.tagGroups || []).map((group) => ({
              ...group,
              tags: (group.tags || []).map((tag) => (tag.id === id ? { ...tag, name: clean } : tag)),
            })),
          }
        })
      }, [])

      const deleteTag = useCallback((id) => {
        setDoc((previous) => {
          if (previous === null) return previous
          return {
            ...previous,
            tagGroups: (previous.tagGroups || []).map((group) => ({
              ...group,
              tags: (group.tags || []).filter((tag) => tag.id !== id),
            })),
            boards: previous.boards.map((item) => ({
              ...item,
              cards: item.cards.map((card) => (!Array.isArray(card.tags) || !card.tags.includes(id)
                ? card
                : { ...card, tags: card.tags.filter((tagId) => tagId !== id) })),
            })),
          }
        })
        setTagFilter((current) => (current === id ? '' : current))
      }, [])

      const deleteTagGroup = useCallback((id) => {
        setDoc((previous) => {
          if (previous === null || id === '') return previous
          const groups = previous.tagGroups || []
          const source = groups.find((group) => group.id === id)
          if (source === undefined) return previous
          const rest = groups.filter((group) => group.id !== id)
          const loose = rest.find((group) => group.id === '')
          const moved = (source.tags || []).map((tag) => ({ ...tag, groupId: '' }))
          if (loose === undefined) rest.push({ id: '', name: '', tags: moved })
          else loose.tags.push(...moved)
          return { ...previous, tagGroups: rest }
        })
      }, [])

      const toggleCardTag = useCallback((cardId, tagId) => {
        updateBoard((current) => ({
          ...current,
          cards: current.cards.map((card) => {
            if (card.id !== cardId || card.kind === 'shape') return card
            const tags = Array.isArray(card.tags) ? card.tags : []
            return { ...card, tags: tags.includes(tagId) ? tags.filter((id) => id !== tagId) : [...tags, tagId].slice(0, 12) }
          }),
        }))
      }, [updateBoard])

      const updateCard = useCallback((id, patch) => {
        updateBoard((current) => ({
          ...current,
          cards: current.cards.map((card) => (card.id === id ? { ...card, ...patch } : card)),
        }))
      }, [updateBoard])

      const forgetImages = useCallback((ids) => {
        for (const id of ids) {
          if (!IMAGE_ID.test(id)) continue
          fetch(`${IMAGE_API}/${id}`, { method: 'DELETE' }).catch(() => {})
        }
      }, [])

      const [pendingImages, setPendingImages] = useState({})

      const attachImages = useCallback(async (cardId, files) => {
        const incoming = Array.from(files || []).filter((file) => IMAGE_MIME.includes(file.type))
        if (incoming.length === 0 || board === null) return
        const current = board.cards.find((card) => card.id === cardId)
        if (current === undefined || current.kind !== 'note') return
        const existing = Array.isArray(current.images) ? current.images : []
        const room = MAX_CARD_IMAGES - existing.length
        if (room <= 0) {
          setNotice(t('imageLimit'))
          return
        }
        if (incoming.length > room) setNotice(t('imageLimit'))
        const locals = []
        for (const file of incoming.slice(0, room)) {
          if (file.size > MAX_IMAGE_BYTES) {
            setNotice(t('imageTooBig'))
            continue
          }
          locals.push({
            key: `local${Math.random().toString(16).slice(2)}`,
            url: URL.createObjectURL(file),
            w: 0,
            h: 0,
            file,
          })
        }
        if (locals.length === 0) return
        setPendingImages((prev) => ({ ...prev, [cardId]: [...(prev[cardId] || []), ...locals] }))
        setSelectedCardId(cardId)
        for (const local of locals) {
          const probe = new Image()
          probe.onload = () => {
            local.w = probe.naturalWidth
            local.h = probe.naturalHeight
            setPendingImages((prev) => ({
              ...prev,
              [cardId]: (prev[cardId] || []).map((item) => (
                item.key === local.key ? { ...item, w: local.w, h: local.h } : item
              )),
            }))
          }
          probe.src = local.url
        }
        const accepted = []
        const failed = new Set()
        for (const local of locals) {
          try {
            const response = await fetch(IMAGE_API, {
              method: 'POST',
              headers: { 'content-type': local.file.type || 'application/octet-stream' },
              body: local.file,
            })
            const payload = await response.json().catch(() => null)
            if (!response.ok || payload === null || !IMAGE_ID.test(payload.id)) {
              setNotice(t('imageFailed'))
              failed.add(local.key)
              URL.revokeObjectURL(local.url)
              continue
            }
            imageObjectUrls.set(payload.id, local.url)
            accepted.push({
              id: payload.id,
              mime: payload.mime,
              w: payload.w || local.w || 0,
              h: payload.h || local.h || 0,
            })
          } catch (_) {
            setNotice(t('imageFailed'))
            failed.add(local.key)
            URL.revokeObjectURL(local.url)
          }
        }
        const done = new Set([...failed, ...locals.map((item) => item.key)])
        setPendingImages((prev) => ({
          ...prev,
          [cardId]: (prev[cardId] || []).filter((item) => !done.has(item.key)),
        }))
        if (accepted.length === 0) return
        updateBoard((currentBoard) => {
          if (currentBoard.id !== (board && board.id)) return currentBoard
          return {
            ...currentBoard,
            cards: currentBoard.cards.map((card) => {
              if (card.id !== cardId) return card
              const next = [...(Array.isArray(card.images) ? card.images : []), ...accepted].slice(0, MAX_CARD_IMAGES)
              const patched = { ...card, images: next, w: Math.max(card.w || 0, 240) }
              return { ...patched, h: fittedNoteHeight(patched) || card.h }
            }),
          }
        })
      }, [board, t, updateBoard])

      const readClipboardImages = useCallback(async () => {
        if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') return []
        try {
          const items = await navigator.clipboard.read()
          const files = []
          for (const item of items) {
            const type = (item.types || []).find((entry) => IMAGE_MIME.includes(entry) || entry.startsWith('image/'))
            if (type === undefined) continue
            const blob = await item.getType(type)
            const mime = IMAGE_MIME.includes(blob.type) ? blob.type : (IMAGE_MIME.includes(type) ? type : 'image/png')
            files.push(new File([blob], 'paste', { type: mime }))
          }
          return files
        } catch (_) {
          return []
        }
      }, [])

      const pastePoint = useCallback(() => {
        const element = canvasRef.current
        const current = viewRef.current
        if (element === null || current === null) return { x: 180, y: 160 }
        const rect = element.getBoundingClientRect()
        return {
          x: (rect.width / 2 - current.x) / current.zoom,
          y: (rect.height / 2 - current.y) / current.zoom,
        }
      }, [])

      const makeImageCard = useCallback(() => {
        if (board === null) return ''
        const point = pastePoint()
        const card = {
          id: uid('c'),
          kind: 'note',
          boardId: '',
          shape: 'rect',
          title: '截图',
          body: '',
          color: 'white',
          x: Math.round(point.x - 150),
          y: Math.round(point.y - 120),
          w: 300,
          h: 220,
          mentions: [],
          images: [],
          type: '',
          questionLevel: '',
          questionKind: '',
          parentQuestionId: '',
          modelLevel: '',
          facet: '',
          source: { title: '', loc: '' },
        }
        updateBoard((current) => ({ ...current, cards: [...current.cards, card] }))
        setSelectedCardId(card.id)
        setSelectedEdgeId(null)
        setEditingCardId(null)
        pasteTargetRef.current = card.id
        pasteKindRef.current = 'note'
        return card.id
      }, [board, pastePoint, updateBoard])

      const takeClipboardImage = useCallback(async (cardId, clipboard, quiet) => {
        if (Date.now() - pasteHandledRef.current < 400) return false
        let files = clipboard ? await imageFilesFrom(clipboard) : []
        // macOS screenshots often omit the file from the paste event. Read the clipboard itself.
        if (files.length === 0) files = await readClipboardImages()
        if (files.length === 0) {
          if (quiet !== true && cardId) setNotice(t('imageNone'))
          return false
        }
        let target = cardId
        if (!target) {
          target = makeImageCard()
          if (!target) return false
        }
        pasteHandledRef.current = Date.now()
        attachImages(target, files)
        return true
      }, [attachImages, makeImageCard, readClipboardImages, t])

      const pasteImages = useCallback((event, cardId) => {
        if (!event || !clipboardLooksLikeImage(event.clipboardData)) return false
        event.preventDefault()
        event.stopPropagation()
        void takeClipboardImage(cardId, event.clipboardData, false)
        return true
      }, [takeClipboardImage])

      useEffect(() => {
        const typingInside = () => {
          const active = document.activeElement
          const root = rootRef.current
          if (active === null || root === null || !root.contains(active)) return false
          return active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable === true
        }
        const onKeyDown = (event) => {
          if ((event.key === 'k' || event.key === 'K') && (event.metaKey || event.ctrlKey) && !event.altKey) {
            event.preventDefault()
            event.stopImmediatePropagation()
            setSearchOpen(true)
            return
          }
          if (event.key !== 'v' && event.key !== 'V') return
          if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
          if (typingInside()) return
          if (!boardArmedRef.current) return
          if (pasteKindRef.current === 'board' || pasteKindRef.current === 'shape') return
          // Do not swallow the paste. macOS screenshots often never appear on that event,
          // so read the clipboard here when no card is waiting to receive it.
          const cardId = pasteTargetRef.current
          if (cardId) return
          event.preventDefault()
          event.stopImmediatePropagation()
          void takeClipboardImage('', null, false)
        }
        const onPaste = (event) => {
          const typing = typingInside()
          if (typing) return
          if (!boardArmedRef.current) return
          if (pasteKindRef.current === 'board' || pasteKindRef.current === 'shape') return
          const cardId = pasteTargetRef.current
          const looksLikeImage = clipboardLooksLikeImage(event.clipboardData)
          if (!looksLikeImage) return
          event.preventDefault()
          event.stopImmediatePropagation()
          void takeClipboardImage(cardId, event.clipboardData, false)
        }
        const onPointerDown = (event) => {
          const root = rootRef.current
          boardArmedRef.current = root !== null && root.contains(event.target)
        }
        window.addEventListener('keydown', onKeyDown, true)
        window.addEventListener('paste', onPaste, true)
        window.addEventListener('pointerdown', onPointerDown, true)
        return () => {
          window.removeEventListener('keydown', onKeyDown, true)
          window.removeEventListener('paste', onPaste, true)
          window.removeEventListener('pointerdown', onPointerDown, true)
        }
      }, [takeClipboardImage])

      const insertIntake = useCallback((incoming) => {
        if (board === null || incoming.length === 0) return 0
        const seen = new Set(board.cards.map((card) => `${card.title}\u0000${card.body}`))
        const fresh = []
        for (const item of incoming) {
          const key = `${item.title}\u0000${item.body}`
          if (seen.has(key)) continue
          seen.add(key)
          fresh.push(item)
        }
        if (fresh.length === 0) return 0
        const right = board.cards.reduce((max, card) => Math.max(max, card.x + card.w), 40)
        const startX = right + 64
        const cards = fresh.map((item, index) => {
          const column = Math.floor(index / 6)
          const row = index % 6
          return {
            id: uid('note'),
            kind: 'note',
            boardId: '',
            shape: 'rect',
            title: item.title,
            body: item.body,
            color: 'white',
            x: Math.round(startX + column * (NOTE_W + 32)),
            y: Math.round(60 + row * (NOTE_H + 28)),
            w: NOTE_W,
            h: NOTE_H,
            mentions: [],
            images: [],
            type: '',
            questionLevel: '',
            questionKind: '',
            parentQuestionId: '',
            modelLevel: '',
            facet: '',
            source: { title: item.source ?? '', loc: '' },
          }
        })
        updateBoard((current) => ({ ...current, cards: [...current.cards, ...cards] }))
        return cards.length
      }, [board, updateBoard])

      const intakeFiles = useCallback(async (files) => {
        const textFiles = files.filter((file) => /\.(md|markdown|txt|text|json|csv|log)$/i.test(file.name)
          || (file.type !== '' && file.type.startsWith('text/')))
        if (textFiles.length === 0) {
          if (files.length > 0) setNotice(t('imageNeedCard'))
          return
        }
        const incoming = []
        let failed = false
        for (const file of textFiles) {
          const text = await file.text().catch(() => '')
          if (text.trim() === '') continue
          try {
            const response = await fetch(INTAKE_API, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ text, source: file.name }),
            })
            const data = await response.json().catch(() => null)
            if (!response.ok) throw new Error('intake-failed')
            for (const card of Array.isArray(data?.cards) ? data.cards : []) {
              incoming.push({ title: card.title, body: card.body, source: file.name })
            }
          } catch (_) {
            failed = true
          }
        }
        const added = insertIntake(incoming)
        if (added > 0) setNotice(t('intakeDone').replace('{n}', String(added)))
        else if (failed) setNotice(t('intakeFailed'))
        else setNotice(t('intakeEmpty'))
      }, [insertIntake, t])

      const updateView = useCallback((patch) => {
        updateBoard((current) => ({ ...current, view: { ...current.view, ...patch } }))
      }, [updateBoard])

      /* 滑动时只挪画布，不重画每张卡片。松手或缩放结束再写回文档。 */
      const paintWorld = useCallback((x, y, zoom) => {
        const world = worldRef.current
        if (world !== null) world.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${zoom})`
      }, [])

      const openImport = useCallback(async () => {
        setImportOpen(true)
        setImportLoading(true)
        setImportError('')
        setImportQuery('')
        setImportSelected([])
        setImportBoards([])
        try {
          const response = await fetch(HEPTA_API, { headers: { accept: 'application/json' }, cache: 'no-store' })
          const data = await response.json().catch(() => null)
          if (response.status === 404 || data?.error === 'heptabase-not-found') {
            setImportError(t('importNoDb'))
            return
          }
          if (!response.ok || data?.ok === false) {
            setImportError(t('importUnavailable'))
            return
          }
          setImportBoards(Array.isArray(data.boards) ? data.boards : [])
        } catch (_) {
          setImportError(t('importUnavailable'))
        } finally {
          setImportLoading(false)
        }
      }, [t])

      const toggleImportBoard = useCallback((id) => {
        setImportSelected((current) => (current.includes(id)
          ? current.filter((item) => item !== id)
          : [...current, id]))
      }, [])

      const toggleAllImport = useCallback(() => {
        const allSelected = importFiltered.length > 0
          && importFiltered.every((item) => importSelected.includes(item.id))
        setImportSelected((current) => {
          const next = new Set(current)
          if (allSelected) {
            for (const item of importFiltered) next.delete(item.id)
          } else {
            for (const item of importFiltered) next.add(item.id)
          }
          return [...next]
        })
      }, [importFiltered, importSelected])

      const runImport = useCallback(async () => {
        if (doc === null || importSelected.length === 0) return
        setImportBusy(true)
        setImportError('')
        try {
          const response = await fetch(HEPTA_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ rootId: doc.rootId, ids: importSelected }),
          })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok === false) {
            setImportError(t('importError'))
            return
          }
          const stats = data.stats ?? { boards: 0, cards: 0 }
          setDoc((previous) => {
            if (previous === null) return previous
            const root = previous.boards.find((item) => item.id === previous.rootId)
            if (root === undefined) return previous
            const boxes = root.cards.filter((card) => card.kind === 'board')
            const offsetY = boxes.length === 0 ? 0 : Math.max(...boxes.map((card) => card.y + BOX_H + 40))
            const rootCards = (Array.isArray(data.rootCards) ? data.rootCards : [])
              .map((card) => ({ ...card, y: card.y + offsetY }))
            const boards = [...previous.boards, ...(Array.isArray(data.boards) ? data.boards : [])]
            const view = { x: 24, y: Math.round(24 - offsetY * 0.9), zoom: 0.9 }
            return {
              ...previous,
              boards: boards.map((item) => (item.id === root.id
                ? { ...item, cards: [...item.cards, ...rootCards], view }
                : item)),
              activeBoardId: root.id,
            }
          })
          setImportOpen(false)
          setImportSelected([])
          setNotice(t('importDone')
            .replace('{boards}', String(stats.boards ?? 0))
            .replace('{cards}', String(stats.cards ?? 0)))
        } catch (_) {
          setImportError(t('importError'))
        } finally {
          setImportBusy(false)
        }
      }, [doc, importSelected, t])

      useEffect(() => {
        try {
          localStorage.setItem('dsh.inkboard.questions.v1', questionsOpen ? '1' : '0')
        } catch (_) {
          // Private mode: the panel just opens fresh next time.
        }
      }, [questionsOpen])

      useEffect(() => {
        if (notice === '') return undefined
        const timer = setTimeout(() => setNotice(''), 4200)
        return () => clearTimeout(timer)
      }, [notice])

      const exitPresent = useCallback(() => {
        presentDrawRef.current = null
        setLivePresentStroke(null)
        setPresentStrokes([])
        setPresentOn(false)
        setPresentTool('marker')
      }, [])

      const togglePresent = useCallback(() => {
        setTidyOn(false)
        setDrawOn(false)
        setMode('select')
        if (presentOn) {
          exitPresent()
          return
        }
        setPresentOn(true)
        setPresentTool('marker')
      }, [exitPresent, presentOn])

      const clearTransient = useCallback(() => {
        setSelectedCardId(null)
        setSelectedEdgeId(null)
        setMode('select')
        setLinkFrom(null)
        setConnectHint('')
        setEditingCardId(null)
        setMenu(null)
        setLinkPreview(null)
        presentDrawRef.current = null
        setLivePresentStroke(null)
        setPresentStrokes([])
        setPresentOn(false)
        setPresentTool('marker')
      }, [])

      const openBoard = useCallback((id) => {
        setDoc((previous) => (previous === null ? previous : { ...previous, activeBoardId: id }))
        clearTransient()
      }, [clearTransient])

      const openQuestion = useCallback((item) => {
        const switched = doc !== null && item.boardId !== doc.activeBoardId
        setDoc((previous) => {
          if (previous === null || item.boardId === previous.activeBoardId) return previous
          return { ...previous, activeBoardId: item.boardId }
        })
        setSelectedCardId(item.card.id)
        setSelectedFigureId(null)
        if (switched) {
          presentDrawRef.current = null
          setLivePresentStroke(null)
          setPresentStrokes([])
          setPresentOn(false)
          setPresentTool('marker')
        }
      }, [doc])

      const goRoot = useCallback(() => {
        if (doc !== null) openBoard(doc.rootId)
      }, [doc, openBoard])

      const goBack = useCallback(() => {
        if (board !== null && board.parentId) openBoard(board.parentId)
        else goRoot()
      }, [board, goRoot, openBoard])

      const renameBoard = useCallback((id, title) => {
        const value = String(title).slice(0, 120)
        setDoc((previous) => {
          if (previous === null) return previous
          return {
            ...previous,
            boards: previous.boards.map((item) => {
              if (item.id === id) return { ...item, title: value }
              let changed = false
              const cards = item.cards.map((card) => {
                if (card.kind !== 'board' || card.boardId !== id) return card
                changed = true
                return { ...card, title: value }
              })
              return changed ? { ...item, cards } : item
            }),
          }
        })
      }, [])

      const addNestedBoxAt = useCallback((point, parentId) => {
        if (doc === null || board === null) return
        const ownerId = parentId || board.id
        const owner = doc.boards.find((item) => item.id === ownerId) || board
        const siblingCount = doc.boards.filter((item) => item.parentId === ownerId).length + 1
        const childId = uid('b')
        /* 最外层放卡片盒，卡片盒里面才放白板。 */
        const base = ownerId === doc.rootId ? t('newCardBoxTitle') : t('newWhiteboardTitle')
        const title = `${base} ${siblingCount}`
        const child = {
          id: childId,
          parentId: ownerId,
          title,
          cards: [],
          edges: [],
          view: { x: 24, y: 24, zoom: 1 },
        }
        const card = {
          id: uid('c'),
          kind: 'board',
          boardId: childId,
          title,
          body: '',
          color: 'gray',
          x: Math.round((owner === board ? point.x : 80 + owner.cards.length * 28) - BOX_W / 2 + (owner.cards.length % 4) * 14),
          y: Math.round((owner === board ? point.y : 80 + owner.cards.length * 18) - BOX_H / 2 + (owner.cards.length % 4) * 14),
          w: BOX_W,
          h: BOX_H,
        }
        setDoc((previous) => {
          if (previous === null) return previous
          const boards = previous.boards.map((item) => (item.id === ownerId
            ? { ...item, cards: [...item.cards, card] }
            : item))
          return { ...previous, boards: [...boards, child] }
        })
        if (owner === board) {
          setEditingCardId(card.id)
          setInlineFocus(null)
          setEditingDraft(title)
        }
        setSelectedCardId(null)
        setSelectedEdgeId(null)
        setMode('select')
        setLinkFrom(null)
        setConnectHint('')
        setMenu(null)
        setLinkPreview(null)
        if (owner !== board) setNotice(t('newOuterBox'))
      }, [board, doc, t])

      const deleteBoardTree = useCallback((rootId, ask) => {
        if (doc === null || rootId === doc.rootId) return
        const ids = boardSubtreeIds(doc.boards, rootId)
        if (ids.size === 0) return
        if (ask && !window.confirm(t('deleteBoxConfirm'))) return
        const imageIds = []
        for (const item of doc.boards) {
          if (!ids.has(item.id)) continue
          for (const card of item.cards) {
            if (!Array.isArray(card.images)) continue
            for (const image of card.images) imageIds.push(image.id)
          }
        }
        forgetImages(imageIds)
        const remaining = doc.boards.filter((item) => !ids.has(item.id))
        const boards = remaining.map((item) => {
          const removed = new Set(item.cards
            .filter((card) => card.kind === 'board' && ids.has(card.boardId))
            .map((card) => card.id))
          if (removed.size === 0) return item
          return {
            ...item,
            cards: item.cards.filter((card) => !removed.has(card.id)),
            edges: item.edges.filter((edge) => !removed.has(edge.from) && !removed.has(edge.to)),
            groups: (item.groups || []).map((group) => ({
              ...group,
              cardIds: group.cardIds.filter((cardId) => !removed.has(cardId)),
            })).filter((group, _index, list) => group.cardIds.length > 0 || list.some((item) => item.parentId === group.id)),
          }
        })
        let activeBoardId = doc.activeBoardId
        if (ids.has(activeBoardId)) {
          const root = doc.boards.find((item) => item.id === rootId)
          const parent = root === undefined ? null : root.parentId
          if (parent && !ids.has(parent) && boards.some((item) => item.id === parent)) {
            activeBoardId = parent
          } else {
            activeBoardId = doc.rootId
          }
        }
        const removedCardIds = new Set()
        for (const item of doc.boards) {
          if (!ids.has(item.id)) continue
          for (const card of item.cards) removedCardIds.add(card.id)
        }
        for (const item of boards) {
          for (const card of item.cards) {
            if (card.kind === 'board' && ids.has(card.boardId)) removedCardIds.add(card.id)
          }
        }
        const cleaned = removedCardIds.size === 0
          ? boards
          : boards.map((item) => ({
            ...item,
            cards: item.cards.map((card) => {
              if (!Array.isArray(card.mentions) || !card.mentions.some((id) => removedCardIds.has(id))) return card
              return { ...card, mentions: card.mentions.filter((id) => !removedCardIds.has(id)) }
            }),
          }))
        setDoc({ ...doc, boards: cleaned, activeBoardId })
        clearTransient()
      }, [clearTransient, doc, forgetImages, t])

      const deleteBoard = useCallback(() => {
        if (board !== null) deleteBoardTree(board.id, true)
      }, [board, deleteBoardTree])

      /* 把一张卡或一个盒子挂到另一个盒子里。targetBoardId 为空时，挂到当前白板。 */
      const moveCardsInto = useCallback((cardIds, targetBoardId) => {
        if (doc === null || board === null) return false
        const ids = [...new Set((cardIds || []).filter((id) => typeof id === 'string' && id !== ''))]
        if (ids.length === 0) return false
        const moving = board.cards.filter((card) => ids.includes(card.id) && card.kind !== 'shape')
        if (moving.length === 0) return false
        const hostId = targetBoardId || board.id
        if (hostId === board.id) return false
        const host = doc.boards.find((item) => item.id === hostId)
        if (host === undefined) return false
        for (const card of moving) {
          if (card.kind === 'board' && card.boardId !== '') {
            if (card.boardId === hostId) return false
            if (boardSubtreeIds(doc.boards, card.boardId).has(hostId)) return false
          }
        }
        const movedIds = new Set(moving.map((card) => card.id))
        const spot = (index) => ({
          x: 48 + (index % 3) * 250,
          y: 48 + Math.floor(index / 3) * 170,
        })
        setDoc((previous) => {
          if (previous === null) return previous
          return {
            ...previous,
            boards: previous.boards.map((item) => {
              if (item.id === board.id) {
                const cards = item.cards.filter((card) => !movedIds.has(card.id))
                const kept = new Set(cards.map((card) => card.id))
                return {
                  ...item,
                  cards,
                  edges: item.edges.filter((edge) => kept.has(edge.from) && kept.has(edge.to)),
                  groups: (item.groups || []).map((group) => ({
                    ...group,
                    cardIds: group.cardIds.filter((id) => !movedIds.has(id)),
                  })).filter((group, _index, list) => group.cardIds.length > 0 || list.some((entry) => entry.parentId === group.id)),
                }
              }
              if (item.id === hostId) {
                const taken = new Set(item.cards.map((card) => card.id))
                const added = moving
                  .filter((card) => !taken.has(card.id))
                  .map((card, index) => {
                    const at = spot(item.cards.length + index)
                    return { ...card, x: at.x, y: at.y }
                  })
                return added.length === 0 ? item : { ...item, cards: [...item.cards, ...added] }
              }
              if (moving.some((card) => card.kind === 'board' && card.boardId === item.id)) {
                const nextParent = moving.find((card) => card.kind === 'board' && card.boardId === item.id)
                return nextParent === undefined ? item : { ...item, parentId: hostId }
              }
              return item
            }),
          }
        })
        setSelectedCardId(null)
        setSelectedIds([])
        setMenu(null)
        setDropBoxId(null)
        return true
      }, [board, doc])

      const removeCard = useCallback((id, ask) => {
        const card = board === null ? undefined : board.cards.find((item) => item.id === id)
        if (card !== undefined && card.kind === 'board' && card.boardId !== '') {
          deleteBoardTree(card.boardId, ask)
          return
        }
        if (ask && !window.confirm(card !== undefined && card.kind === 'shape' ? t('deleteShapeConfirm') : t('deleteCardConfirm'))) return
        if (card !== undefined && Array.isArray(card.images)) forgetImages(card.images.map((image) => image.id))
        updateBoard((current) => ({
          ...current,
          cards: current.cards.filter((item) => item.id !== id),
          edges: current.edges.filter((edge) => edge.from !== id && edge.to !== id),
          groups: (current.groups || []).map((group) => ({
            ...group,
            cardIds: group.cardIds.filter((cardId) => cardId !== id),
          })).filter((group, _index, list) => group.cardIds.length > 0 || list.some((item) => item.parentId === group.id)),
        }))
        setDoc((previous) => {
          if (previous === null) return previous
          return {
            ...previous,
            boards: previous.boards.map((item) => ({
              ...item,
              cards: item.cards.map((card) => {
                if (!Array.isArray(card.mentions) || !card.mentions.includes(id)) return card
                return { ...card, mentions: card.mentions.filter((mentionId) => mentionId !== id) }
              }),
            })),
          }
        })
        setSelectedCardId((current) => (current === id ? null : current))
        setSelectedIds((current) => current.filter((item) => item !== id))
        setLinkFrom((current) => (current === id ? null : current))
        setEditingCardId((current) => (current === id ? null : current))
        setMenu(null)
      }, [board, deleteBoardTree, forgetImages, t, updateBoard])

      const cardsInRect = useCallback((rect) => {
        if (board === null) return []
        const hidden = new Set()
        for (const figure of board.figures || []) {
          if (figure.template !== 'mindmap') continue
          for (const slot of Object.values(figure.slots || {})) {
            if (slot.cardId) hidden.add(slot.cardId)
          }
        }
        const left = Math.min(rect.x, rect.x + rect.w)
        const top = Math.min(rect.y, rect.y + rect.h)
        const right = Math.max(rect.x, rect.x + rect.w)
        const bottom = Math.max(rect.y, rect.y + rect.h)
        return board.cards.filter((card) => {
          if (hidden.has(card.id)) return false
          const size = cardSize(card)
          return card.x < right && card.x + size.w > left && card.y < bottom && card.y + size.h > top
        }).map((card) => card.id)
      }, [board])

      const removeSelected = useCallback(() => {
        const ids = selectedIds.length > 1
          ? selectedIds
          : selectedCardId === null ? [] : [selectedCardId]
        if (ids.length === 0 || board === null) return
        if (ids.length === 1) {
          removeCard(ids[0], true)
          return
        }
        const chosen = board.cards.filter((card) => ids.includes(card.id))
        if (!window.confirm(t('deleteSelectedConfirm').replace('{n}', String(chosen.length)))) return
        const boxes = chosen.filter((card) => card.kind === 'board' && card.boardId !== '')
        const notes = chosen.filter((card) => !(card.kind === 'board' && card.boardId !== ''))
        for (const card of notes) {
          if (Array.isArray(card.images)) forgetImages(card.images.map((image) => image.id))
        }
        const noteIds = new Set(notes.map((card) => card.id))
        if (noteIds.size > 0) {
          updateBoard((current) => ({
            ...current,
            cards: current.cards.filter((item) => !noteIds.has(item.id)),
            edges: current.edges.filter((edge) => !noteIds.has(edge.from) && !noteIds.has(edge.to)),
            groups: (current.groups || []).map((group) => ({
              ...group,
              cardIds: group.cardIds.filter((cardId) => !noteIds.has(cardId)),
            })).filter((group, _index, list) => group.cardIds.length > 0 || list.some((item) => item.parentId === group.id)),
          }))
          setDoc((previous) => {
            if (previous === null) return previous
            return {
              ...previous,
              boards: previous.boards.map((item) => ({
                ...item,
                cards: item.cards.map((card) => {
                  if (!Array.isArray(card.mentions) || !card.mentions.some((id) => noteIds.has(id))) return card
                  return { ...card, mentions: card.mentions.filter((id) => !noteIds.has(id)) }
                }),
              })),
            }
          })
        }
        for (const card of boxes) deleteBoardTree(card.boardId, false)
        setSelectedIds([])
        setSelectedCardId(null)
        setSelectedEdgeId(null)
        setMenu(null)
      }, [board, deleteBoardTree, forgetImages, removeCard, selectedCardId, selectedIds, t, updateBoard])

      const runExport = useCallback(async (format) => {
        if (doc === null) {
          setExportError(true)
          return
        }
        setExportBusy(format)
        setExportError(false)
        try {
          const response = await fetch(EXPORT_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ format, doc, images: exportImages }),
          })
          if (!response.ok) throw new Error('export-failed')
          const blob = await response.blob()
          const disposition = response.headers.get('content-disposition') || ''
          const match = /filename\*=UTF-8''([^;]+)/.exec(disposition)
          const fallback = format === 'zip' ? 'inkboard.zip' : 'inkboard.md'
          const name = match === null ? fallback : decodeURIComponent(match[1])
          const url = URL.createObjectURL(blob)
          const anchor = document.createElement('a')
          anchor.href = url
          anchor.download = name
          anchor.style.display = 'none'
          document.body.appendChild(anchor)
          anchor.click()
          anchor.remove()
          setTimeout(() => URL.revokeObjectURL(url), 4000)
          setExportOpen(false)
        } catch (_) {
          setExportError(true)
        } finally {
          setExportBusy('')
        }
      }, [doc, exportImages])

      useEffect(() => {
        if (!exportOpen || obsidianVaults !== null) return undefined
        let alive = true
        fetch(OBSIDIAN_API, { headers: { accept: 'application/json' }, cache: 'no-store' })
          .then((response) => (response.ok ? response.json() : null))
          .then((data) => {
            if (!alive) return
            const vaults = Array.isArray(data?.vaults) ? data.vaults : []
            setObsidianVaults(vaults)
            setObsidianVault((current) => (current === '' && vaults.length > 0 ? vaults[0].path : current))
          })
          .catch(() => { if (alive) setObsidianVaults([]) })
        return () => { alive = false }
      }, [exportOpen, obsidianVaults])

      const sendToObsidian = useCallback(async () => {
        if (doc === null || obsidianVault === '' || obsidianBusy) return
        setObsidianBusy(true)
        try {
          const response = await fetch(OBSIDIAN_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              vault: obsidianVault,
              folder: obsidianFolder,
              images: exportImages,
              doc,
            }),
          })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok !== true) throw new Error('obsidian-failed')
          setNotice(t('obsidianDone')
            .replace('{folder}', data.folder ?? obsidianFolder)
            .replace('{files}', String(data.files ?? 0)))
          setExportOpen(false)
        } catch (_) {
          setNotice(t('obsidianFailed'))
        } finally {
          setObsidianBusy(false)
        }
      }, [doc, exportImages, obsidianBusy, obsidianFolder, obsidianVault, t])

      const reloadFromHost = useCallback(async () => {
        try {
          const response = await fetch(API, { headers: { accept: 'application/json' }, cache: 'no-store' })
          if (!response.ok) return false
          const remote = normalizeDoc(await response.json())
          if (remote === null) return false
          setDoc(remote)
          return true
        } catch (_) {
          return false
        }
      }, [])

      const refreshSources = useCallback(async () => {
        try {
          const response = await fetch(SOURCES_API, { headers: { accept: 'application/json' }, cache: 'no-store' })
          if (!response.ok) return null
          const data = await response.json().catch(() => null)
          if (data?.sources) setSourcesStatus(data.sources)
          return data?.sources ?? null
        } catch (_) {
          return null
        }
      }, [])

      const loadWereadBooks = useCallback(async () => {
        setWereadBusy('books')
        setWereadError('')
        try {
          const response = await fetch(`${WEREAD_API}/books`, { headers: { accept: 'application/json' }, cache: 'no-store' })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok !== true) {
            setWereadError(data?.message ?? t('sourcesFailed'))
            return
          }
          setWereadBooks(Array.isArray(data.books) ? data.books : [])
        } catch (_) {
          setWereadError(t('sourcesFailed'))
        } finally {
          setWereadBusy('')
        }
      }, [t])

      const saveWereadKey = useCallback(async () => {
        const key = wereadKeyDraft.trim()
        if (key === '') {
          setWereadError(t('sourcesNoKey'))
          return
        }
        setWereadBusy('save')
        setWereadError('')
        try {
          const response = await fetch(SOURCES_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: 'weread', key }),
          })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok !== true) {
            setWereadError(response.status === 401 ? t('sourcesBadKey') : (data?.message ?? t('sourcesFailed')))
            return
          }
          setSourcesStatus(data.sources ?? null)
          setWereadKeyDraft('')
          void loadWereadBooks()
        } catch (_) {
          setWereadError(t('sourcesFailed'))
        } finally {
          setWereadBusy('')
        }
      }, [loadWereadBooks, t, wereadKeyDraft])

      const clearWereadKey = useCallback(async () => {
        setWereadBusy('clear')
        try {
          await fetch(SOURCES_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: 'weread', key: '' }),
          })
          setWereadBooks(null)
          setWereadSelected([])
          setSourcesStatus(null)
          void refreshSources()
        } finally {
          setWereadBusy('')
        }
      }, [refreshSources])

      const flushSave = useCallback(async () => {
        if (saveTimer.current !== null) {
          clearTimeout(saveTimer.current)
          saveTimer.current = null
        }
        const pending = pendingRef.current
        if (pending === null) return
        try {
          await fetch(API, {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(pending),
          })
        } catch (_) {
          // The pull writes its own copy and the page merges the result below.
        }
      }, [])

      useEffect(() => {
        if (props.workWindow !== true) return undefined
        workBus.flush = flushSave
        return () => {
          if (workBus.flush === flushSave) workBus.flush = null
        }
      }, [props.workWindow, flushSave])

      /* 同步结果直接并进页面上的文档，再去读盘：避免和待保存的旧快照抢写。 */
      const mergeWereadBooks = useCallback((rootId, books) => {
        const element = canvasRef.current
        const rect = element === null ? null : element.getBoundingClientRect()
        const boxCards = books.map((item) => item.boxCard).filter((card) => card !== null)
        setDoc((previous) => {
          if (previous === null) return previous
          const incoming = new Map(books.map((item) => [item.board.id, item.board]))
          const boards = previous.boards.map((board) => incoming.get(board.id) ?? board)
          for (const item of books) {
            if (!previous.boards.some((board) => board.id === item.board.id)) boards.push(item.board)
          }
          const first = boxCards[0] ?? null
          return {
            ...previous,
            activeBoardId: rootId,
            boards: boards.map((board) => {
              if (board.id !== rootId) return board
              const incomingBoxes = new Map(boxCards.map((card) => [card.id, card]))
              const replaced = board.cards.map((card) => incomingBoxes.get(card.id) ?? card)
              const missing = boxCards.filter((card) => !board.cards.some((item) => item.id === card.id))
              const cards = [...replaced, ...missing]
              if (first === null || rect === null) return { ...board, cards }
              return {
                ...board,
                cards,
                view: {
                  ...board.view,
                  x: Math.round(rect.width / 2 - (first.x + first.w / 2) * board.view.zoom),
                  y: Math.round(rect.height / 2 - (first.y + first.h / 2) * board.view.zoom),
                },
              }
            }),
          }
        })
        setSelectedCardId(boxCards.length > 0 ? boxCards[0].id : null)
        setSelectedEdgeId(null)
        setSelectedIds([])
        setSelectedFigureId(null)
        setSelectedStrokeId(null)
      }, [])

      const pullWeread = useCallback(async () => {
        if (wereadSelected.length === 0) {
          setWereadError(t('sourcesNeedBook'))
          return
        }
        if (!pullHighlights && !pullThoughts && !pullPopular && !pullReviews) {
          setWereadError(t('sourcesNeedKind'))
          return
        }
        setWereadBusy('pull')
        setWereadError('')
        try {
          const books = (wereadBooks ?? [])
            .filter((item) => wereadSelected.includes(item.bookId))
            .map((item) => ({ id: item.bookId, title: item.title }))
          await flushSave()
          const response = await fetch(`${WEREAD_API}/pull`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              books,
              highlights: pullHighlights,
              thoughts: pullThoughts,
              popular: pullPopular,
              reviews: pullReviews,
              boxId: wereadBoxId ?? '',
            }),
          })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok !== true) {
            const message = data?.message ?? t('sourcesFailed')
            setWereadError(message)
            setNotice(message)
            return
          }
          const created = Array.isArray(data.books) ? data.books.filter((item) => item.board) : []
          const rootId = data.placed === 'box' ? data.boardId : (doc?.rootId ?? data.boardId)
          mergeWereadBooks(rootId, created)
          setSourcesOpen(false)
          setWereadSelected([])
          const added = created.reduce((sum, item) => sum + (item.added ?? 0), 0)
          const linked = created.reduce((sum, item) => sum + (item.linked ?? 0), 0)
          const pulledAt = Date.now()
          setWereadBooks((current) => (current ?? []).map((item) => (
            wereadSelected.includes(item.bookId) ? { ...item, pulledAt } : item
          )))
          setNotice(added === 0
            ? t('sourcesNothingNew')
            : `${t('sourcesNewOnly').replace('{n}', String(added))} ${t('sourcesPulled')
              .replace('{n}', String(added))
              .replace('{links}', String(linked))
              .replace('{board}', String(data.board ?? ''))}`)
        } catch (error) {
          const message = error instanceof Error ? error.message : t('sourcesFailed')
          setWereadError(message)
          setNotice(message)
        } finally {
          setWereadBusy('')
        }
      }, [board, doc, flushSave, mergeWereadBooks, pullHighlights, pullPopular, pullReviews, pullThoughts, t, wereadBooks, wereadBoxId, wereadSelected])

      const loadGetnote = useCallback(async (page = 1) => {
        setGetnoteBusy(page === 1 ? 'notes' : 'more')
        setGetnoteError('')
        try {
          const response = await fetch(`${GETNOTE_API}/topics?page=${page}`, { headers: { accept: 'application/json' }, cache: 'no-store' })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok !== true) {
            setGetnoteError(data?.message ?? t('sourcesFailed'))
            return
          }
          const incoming = Array.isArray(data.topics) ? data.topics : []
          setGetnoteTopics((current) => (page === 1 ? incoming : [...(current ?? []), ...incoming]))
          setGetnotePage(page)
          setGetnoteMore(data.hasMore === true)
        } catch (_) {
          setGetnoteError(t('sourcesFailed'))
        } finally {
          setGetnoteBusy('')
        }
      }, [t])

      const saveGetnote = useCallback(async () => {
        const paste = getnoteKeyDraft.trim()
        if (paste === '') {
          setGetnoteError(t('sourcesNoKey'))
          return
        }
        setGetnoteBusy('save')
        setGetnoteError('')
        try {
          const response = await fetch(SOURCES_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: 'getnote', paste }),
          })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok !== true) {
            setGetnoteError(data?.message ?? t('sourcesBadKey'))
            return
          }
          setSourcesStatus(data.sources ?? null)
          setGetnoteClientDraft('')
          setGetnoteKeyDraft('')
          setGetnoteSetupOpen(false)
          void loadGetnote('')
        } catch (_) {
          setGetnoteError(t('sourcesFailed'))
        } finally {
          setGetnoteBusy('')
        }
      }, [getnoteKeyDraft, loadGetnote, t])

      const clearGetnote = useCallback(async () => {
        setGetnoteBusy('clear')
        try {
          await fetch(SOURCES_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: 'getnote', clientId: '', key: '' }),
          })
          setGetnoteTopics(null)
          setGetnoteSelected([])
          setGetnoteOpen(null)
          setGetnoteNotes(null)
          setGetnoteNotePick([])
          setGetnotePage(1)
          setGetnoteMore(false)
          void refreshSources()
        } finally {
          setGetnoteBusy('')
        }
      }, [refreshSources])

      const loadTopicNotes = useCallback(async (topic, page = 1) => {
        if (topic === null || topic.id === '') return
        setGetnoteBusy(page === 1 ? 'notes' : 'more')
        setGetnoteError('')
        try {
          const response = await fetch(`${GETNOTE_API}/topic-notes?topic=${encodeURIComponent(topic.id)}&page=${page}`, {
            headers: { accept: 'application/json' },
            cache: 'no-store',
          })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok !== true) {
            setGetnoteError(data?.message ?? t('sourcesFailed'))
            return
          }
          const incoming = Array.isArray(data.notes) ? data.notes : []
          setGetnoteNotes((current) => (page === 1 ? incoming : [...(current ?? []), ...incoming]))
          setGetnoteNotePage(page)
          setGetnoteNoteMore(data.hasMore === true)
        } catch (_) {
          setGetnoteError(t('sourcesFailed'))
        } finally {
          setGetnoteBusy('')
        }
      }, [t])

      const openGetnoteTopic = useCallback((topic) => {
        setWereadQuery('')
        setGetnoteOpen(topic)
        setGetnoteNotes(null)
        setGetnoteNotePick([])
        setGetnoteNoteMore(false)
        void loadTopicNotes(topic, 1)
      }, [loadTopicNotes])

      const pullGetnote = useCallback(async () => {
        const pickedNotes = (getnoteNotes ?? []).filter((item) => getnoteNotePick.includes(item.id))
        const picked = getnoteOpen === null
          ? (getnoteTopics ?? []).filter((item) => getnoteSelected.includes(item.id))
          : []
        if (getnoteOpen !== null && pickedNotes.length === 0) {
          setGetnoteError(t('sourcesGetnotePick'))
          return
        }
        if (getnoteOpen === null && picked.length === 0) {
          setGetnoteError(t('sourcesNeedBook'))
          return
        }
        setGetnoteBusy('pull')
        setGetnoteError('')
        try {
          await flushSave()
          const response = await fetch(`${GETNOTE_API}/pull`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(getnoteOpen === null
              ? { topics: picked.map((item) => ({ id: item.id, name: item.name })) }
              : {
                topic: { id: getnoteOpen.id, name: getnoteOpen.name },
                notes: pickedNotes.map((item) => ({
                  id: item.id,
                  title: item.title,
                  type: item.type,
                  excerpt: item.excerpt,
                })),
                boxId: getnoteBoxId ?? '',
              }),
          })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok !== true) {
            const message = data?.message ?? t('sourcesFailed')
            setGetnoteError(message)
            setNotice(message)
            return
          }
          const created = Array.isArray(data.books) ? data.books.filter((item) => item.board) : []
          mergeWereadBooks(data.placed === 'board' ? data.boardId : (doc?.rootId ?? data.boardId), created)
          setSourcesOpen(false)
          setGetnoteSelected([])
          setGetnoteNotePick([])
          const added = created.reduce((sum, item) => sum + (item.added ?? 0), 0)
          const pulledAt = Date.now()
          setGetnoteTopics((current) => (current ?? []).map((item) => (
            getnoteSelected.includes(item.id) || item.id === getnoteOpen?.id ? { ...item, pulledAt } : item
          )))
          setGetnoteNotes((current) => (current ?? []).map((item) => (
            getnoteNotePick.includes(item.id) ? { ...item, pulledAt } : item
          )))
          setNotice(added === 0
            ? t('sourcesNothingNew')
            : `${t('sourcesNewOnly').replace('{n}', String(added))} ${t('sourcesPulled')
              .replace('{n}', String(added))
              .replace('{links}', '0')
              .replace('{board}', String(data.board ?? ''))}`)
        } catch (_) {
          setGetnoteError(t('sourcesFailed'))
        } finally {
          setGetnoteBusy('')
        }
      }, [board, doc, flushSave, getnoteBoxId, getnoteNotePick, getnoteNotes, getnoteOpen, getnoteSelected, getnoteTopics, mergeWereadBooks, t])

      const loadGithub = useCallback(async () => {
        setGithubBusy('notes')
        setGithubError('')
        try {
          const response = await fetch(`${GITHUB_API}/repos`, { headers: { accept: 'application/json' }, cache: 'no-store' })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok !== true) {
            setGithubError(data?.message ?? t('sourcesFailed'))
            return
          }
          setGithubRepos(Array.isArray(data.repos) ? data.repos : [])
        } catch (_) {
          setGithubError(t('sourcesFailed'))
        } finally {
          setGithubBusy('')
        }
      }, [t])

      const saveGithub = useCallback(async () => {
        const token = githubTokenDraft.trim()
        if (token === '') {
          setGithubError(t('sourcesNoKey'))
          return
        }
        setGithubBusy('save')
        setGithubError('')
        try {
          const response = await fetch(SOURCES_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: 'github', token }),
          })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok !== true) {
            setGithubError(data?.message ?? t('sourcesBadKey'))
            return
          }
          setSourcesStatus(data.sources ?? null)
          setGithubTokenDraft('')
          setGithubSetupOpen(false)
          void loadGithub()
        } catch (_) {
          setGithubError(t('sourcesFailed'))
        } finally {
          setGithubBusy('')
        }
      }, [githubTokenDraft, loadGithub, t])

      const clearGithub = useCallback(async () => {
        setGithubBusy('clear')
        try {
          await fetch(SOURCES_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: 'github', token: '' }),
          })
          setGithubRepos(null)
          setGithubSelected([])
          void refreshSources()
        } finally {
          setGithubBusy('')
        }
      }, [refreshSources])

      const pullGithub = useCallback(async () => {
        if (githubSelected.length === 0) {
          setGithubError(t('sourcesNeedBook'))
          return
        }
        setGithubBusy('pull')
        setGithubError('')
        try {
          await flushSave()
          const response = await fetch(`${GITHUB_API}/pull`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ repos: githubSelected }),
          })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok !== true) {
            const message = data?.message ?? t('sourcesFailed')
            setGithubError(message)
            setNotice(message)
            return
          }
          const created = Array.isArray(data.books) ? data.books.filter((item) => item.board) : []
          mergeWereadBooks(doc?.rootId ?? data.boardId, created)
          setSourcesOpen(false)
          setGithubSelected([])
          const added = created.reduce((sum, item) => sum + (item.added ?? 0), 0)
          const pulledAt = Date.now()
          setGithubRepos((current) => (current ?? []).map((item) => (
            githubSelected.includes(item.fullName) ? { ...item, pulledAt } : item
          )))
          setNotice(added === 0
            ? t('sourcesNothingNew')
            : t('sourcesNewOnly').replace('{n}', String(added)))
        } catch (_) {
          setGithubError(t('sourcesFailed'))
        } finally {
          setGithubBusy('')
        }
      }, [doc, flushSave, githubSelected, mergeWereadBooks, t])

      const copyText = useCallback(async (text, hint) => {
        try {
          await navigator.clipboard.writeText(text)
          setCopiedHint(hint)
          setTimeout(() => setCopiedHint(''), 1800)
          return true
        } catch (_) {
          setCopiedHint('')
          return false
        }
      }, [])

      const copyAgentPrompt = useCallback(async () => {
        if (doc === null || board === null) return
        const byId = new Map(doc.boards.map((item) => [item.id, item]))
        const parts = []
        let cursor = board
        const seen = new Set()
        while (cursor !== undefined && cursor !== null && !seen.has(cursor.id)) {
          seen.add(cursor.id)
          parts.unshift((cursor.title || '白板').replace(/\//g, '／'))
          cursor = cursor.parentId === null ? undefined : byId.get(cursor.parentId)
        }
        const path = parts.join('/')
        const picked = board.cards.filter((card) => selectedIds.includes(card.id) && card.kind !== 'board')
        const focus = picked.length > 0
          ? picked.map((card) => card.title || card.body.split('\n')[0] || card.id).filter((title) => title !== '').slice(0, 12)
          : []
        const focusLine = focus.length > 0 ? `\n先看这几张卡片：${focus.join('、')}。` : ''
        const prompt = `请用智慧白板（inkboard）读取白板「${path}」。先调用 inkboard_read_board，board 参数用「${path}」。需要某一张卡片再调用 inkboard_read_card，需要找内容再调用 inkboard_search。只根据读到的卡片回答，不要编造白板里没有的内容。现在先用三句话说明这块白板在讲什么。${focusLine}`
        const copied = await copyText(prompt, 'handoff')
        setNotice(copied ? t('handoffCopied') : t('handoffFailed'))
      }, [board, copyText, doc, selectedIds, t])

      const openSources = useCallback(async () => {
        setSourcesOpen(true)
        setWereadError('')
        setSourcesExpanded('')
        const status = await refreshSources()
        if (status?.weread?.configured === true) void loadWereadBooks()
      }, [loadWereadBooks, refreshSources])

      const removeEdge = useCallback((id) => {
        updateBoard((current) => ({ ...current, edges: current.edges.filter((edge) => edge.id !== id) }))
        setSelectedEdgeId((current) => (current === id ? null : current))
        setMenu(null)
      }, [updateBoard])

      const updateEdge = useCallback((id, patch) => {
        updateBoard((current) => ({
          ...current,
          edges: current.edges.map((edge) => (edge.id === id ? { ...edge, ...patch } : edge)),
        }))
      }, [updateBoard])

      const resolveCommandCard = (query, cards, selectedId) => {
        const cleaned = String(query || '').trim().replace(/^[「『“"']|[」』”"']$/g, '').trim()
        if (/^(选中的|这个|它|当前选中的)/.test(cleaned) && selectedId !== null) {
          const selected = cards.find((card) => card.id === selectedId)
          if (selected !== undefined) return { card: selected }
        }
        const normalized = normalizeCommandName(cleaned)
        if (normalized === '') return { error: '没听清卡片名。', fatal: true }
        const exact = cards.filter((card) => normalizeCommandName(card.title) === normalized)
        if (exact.length === 1) return { card: exact[0] }
        if (exact.length > 1) {
          return { error: `「${cleaned}」匹配到多张：${exact.slice(0, 3).map((card) => card.title || '未命名').join('、')}。`, fatal: true }
        }
        const partial = cards.filter((card) => {
          const title = normalizeCommandName(card.title)
          return title !== '' && (title.includes(normalized) || normalized.includes(title))
        })
        if (partial.length === 1) return { card: partial[0] }
        if (partial.length === 0) return { error: `没找到「${cleaned}」。`, fatal: false }
        return { error: `「${cleaned}」匹配到多张：${partial.slice(0, 3).map((card) => card.title || '未命名').join('、')}。`, fatal: true }
      }

      const parseLocalCommand = useCallback((raw) => {
        if (board === null) return { handled: true, reply: '先打开一个白板。' }
        let text = String(raw || '').trim().replace(/[。！？!?]+$/g, '').trim()
        text = text.replace(/^(请|帮我|帮忙|麻烦你?)/, '').trim()
        if (text === '') return { handled: true, reply: '说一条指令，比如“把灵感移到项目右边”。' }
        const cards = board.cards
        const zoom = board.view.zoom
        const rect = canvasRef.current?.getBoundingClientRect?.()
        const viewportWidth = (rect?.width || 900) / zoom
        const viewportHeight = (rect?.height || 700) / zoom
        const left = -board.view.x / zoom
        const top = -board.view.y / zoom
        const movingOp = (card, x, y) => ({
          op: 'move', cardId: card.id, x: Math.round(x), y: Math.round(y),
        })

        if (/^(放大|放大一点|近一点|放大画布)$/.test(text)) {
          return { handled: true, reply: '已放大。', operations: [{ op: 'zoom', zoom: Math.min(2, Math.round(zoom * 120) / 100) }] }
        }
        if (/^(缩小|缩小一点|远一点|缩小画布)$/.test(text)) {
          return { handled: true, reply: '已缩小。', operations: [{ op: 'zoom', zoom: Math.max(0.25, Math.round(zoom * 83) / 100) }] }
        }
        if (/^(回到原点|重置视图|复位|回到左上角)$/.test(text)) {
          return { handled: true, reply: '已回到原点。', operations: [{ op: 'view', x: 18, y: 18, zoom: 1 }] }
        }
        if (/^(取消选中|取消选择|取消)$/.test(text)) {
          return { handled: true, reply: '已取消选中。', operations: [], clearSelection: true }
        }
        if (/^(撤销|撤回|undo)$/.test(text)) {
          return { handled: true, reply: '撤销上一条。', operations: [], undo: true }
        }
        if (/^(帮助|你能做什么|怎么用|使用说明|help)$/.test(text)) {
          return { handled: true, reply: '可以说：整理、整理选中的、放大、把 A 移到 B 右边、把 A 和 B 连起来、把 A 改成黄色、打开 A、撤销。' }
        }

        const relative = text.match(/^把(.+?)(?:移到|移动到|放到|放在)(.+?)(?:的)?(左边|左侧|右边|右侧|上边|上面|下边|下面|旁边)$/)
        if (relative !== null) {
          const from = resolveCommandCard(relative[1], cards, selectedCardId)
          const to = resolveCommandCard(relative[2], cards, selectedCardId)
          if (from.error !== undefined && from.fatal) return { handled: true, reply: from.error }
          if (to.error !== undefined && to.fatal) return { handled: true, reply: to.error }
          if (from.card === undefined || to.card === undefined) return { handled: false }
          if (from.card.id === to.card.id) return { handled: true, reply: '同一张卡片不用挪。' }
          const a = cardSize(from.card)
          const b = cardSize(to.card)
          let x = to.card.x
          let y = to.card.y
          if (relative[3] === '右边' || relative[3] === '右侧' || relative[3] === '旁边') {
            x = to.card.x + b.w + 40
            y = to.card.y + (b.h - a.h) / 2
          } else if (relative[3] === '左边' || relative[3] === '左侧') {
            x = to.card.x - a.w - 40
            y = to.card.y + (b.h - a.h) / 2
          } else if (relative[3] === '上边' || relative[3] === '上面') {
            x = to.card.x + (b.w - a.w) / 2
            y = to.card.y - a.h - 40
          } else {
            x = to.card.x + (b.w - a.w) / 2
            y = to.card.y + b.h + 40
          }
          return { handled: true, reply: `把「${from.card.title || '未命名'}」挪到了「${to.card.title || '未命名'}」${relative[3]}。`, operations: [movingOp(from.card, x, y)] }
        }

        const placed = text.match(/^把(.+?)(?:移到|移动到|放到|放在)(?:画布)?(中间|正中间|左上角|右上角|左下角|右下角)$/)
        if (placed !== null) {
          const target = resolveCommandCard(placed[1], cards, selectedCardId)
          if (target.error !== undefined && target.fatal) return { handled: true, reply: target.error }
          if (target.card === undefined) return { handled: false }
          const size = cardSize(target.card)
          const margin = 48
          let x = left + (viewportWidth - size.w) / 2
          let y = top + (viewportHeight - size.h) / 2
          if (placed[2] === '左上角') { x = left + margin; y = top + margin }
          if (placed[2] === '右上角') { x = left + viewportWidth - size.w - margin; y = top + margin }
          if (placed[2] === '左下角') { x = left + margin; y = top + viewportHeight - size.h - margin }
          if (placed[2] === '右下角') { x = left + viewportWidth - size.w - margin; y = top + viewportHeight - size.h - margin }
          return { handled: true, reply: `把「${target.card.title || '未命名'}」移到了${placed[2]}。`, operations: [movingOp(target.card, x, y)] }
        }

        const nudged = text.match(/^把(.+?)向(左|右|上|下)(?:移动|挪动|移|挪)?(\d+)(?:像素|px)?$/)
        if (nudged !== null) {
          const target = resolveCommandCard(nudged[1], cards, selectedCardId)
          if (target.error !== undefined && target.fatal) return { handled: true, reply: target.error }
          if (target.card === undefined) return { handled: false }
          const distance = Math.max(1, Math.min(5000, Number(nudged[3]) || 100))
          const dx = nudged[2] === '左' ? -distance : nudged[2] === '右' ? distance : 0
          const dy = nudged[2] === '上' ? -distance : nudged[2] === '下' ? distance : 0
          return { handled: true, reply: `把「${target.card.title || '未命名'}」向${nudged[2]}移动了 ${distance}px。`, operations: [{ op: 'moveRelative', cardId: target.card.id, dx, dy }] }
        }

        const colored = text.match(/^把(.+?)(?:改成|变成|改为|设为|涂成|换成)(白色|黄色|橙色|绿色|蓝色|紫色|粉色|灰色)$/)
        if (colored !== null) {
          const target = resolveCommandCard(colored[1], cards, selectedCardId)
          if (target.error !== undefined && target.fatal) return { handled: true, reply: target.error }
          if (target.card === undefined) return { handled: false }
          if (target.card.kind === 'board') {
            return { handled: true, reply: '盒子本身是灰底；把里面的卡片改色会显示在盒子里。' }
          }
          const map = { 白色: 'white', 黄色: 'yellow', 橙色: 'orange', 绿色: 'green', 蓝色: 'blue', 紫色: 'purple', 粉色: 'pink', 灰色: 'gray' }
          return { handled: true, reply: `把「${target.card.title || '未命名'}」改成了${colored[2]}。`, operations: [{ op: 'color', cardId: target.card.id, color: map[colored[2]] }] }
        }

        const connected = text.match(/^把(.+?)(?:和|跟|与)(.+?)(?:连起来|连上|连线|连接)$/)
        if (connected !== null) {
          const from = resolveCommandCard(connected[1], cards, selectedCardId)
          const to = resolveCommandCard(connected[2], cards, selectedCardId)
          if (from.error !== undefined && from.fatal) return { handled: true, reply: from.error }
          if (to.error !== undefined && to.fatal) return { handled: true, reply: to.error }
          if (from.card === undefined || to.card === undefined) return { handled: false }
          if (from.card.id === to.card.id) return { handled: true, reply: '同一张卡片不用连线。' }
          const exists = board.edges.some((edge) =>
            (edge.from === from.card.id && edge.to === to.card.id)
            || (edge.from === to.card.id && edge.to === from.card.id))
          if (exists) return { handled: true, reply: '这两张已经连着了。' }
          return { handled: true, reply: `把「${from.card.title || '未命名'}」和「${to.card.title || '未命名'}」连起来了。`, operations: [{ op: 'connect', from: from.card.id, to: to.card.id }] }
        }

        const selected = text.match(/^(?:选中|选择)(.+)$/)
        if (selected !== null) {
          const target = resolveCommandCard(selected[1], cards, selectedCardId)
          if (target.error !== undefined && target.fatal) return { handled: true, reply: target.error }
          if (target.card === undefined) return { handled: false }
          return { handled: true, reply: `选中了「${target.card.title || '未命名'}」。`, operations: [{ op: 'select', cardId: target.card.id }] }
        }

        const opened = text.match(/^(?:打开|进入)(.+)$/)
        if (opened !== null) {
          const target = resolveCommandCard(opened[1], cards, selectedCardId)
          if (target.error !== undefined && target.fatal) return { handled: true, reply: target.error }
          if (target.card === undefined) return { handled: false }
          if (target.card.kind !== 'board' || target.card.boardId === '') {
            return { handled: true, reply: `「${target.card.title || '未命名'}」是笔记卡片，不是盒子。`, operations: [{ op: 'select', cardId: target.card.id }] }
          }
          return { handled: true, reply: `打开「${target.card.title || '未命名'}」。`, operations: [{ op: 'open', cardId: target.card.id }] }
        }
        return { handled: false }
      }, [board, canvasRef, selectedCardId, selectedIds])

      const applyAssistantPlan = useCallback((plan) => {
        if (doc === null || board === null) return
        const operations = Array.isArray(plan?.operations) ? plan.operations : []
        const reply = typeof plan?.reply === 'string' && plan.reply.trim() !== ''
          ? plan.reply.trim()
          : '已按你的说法调整。'
        setAssistantReply(reply)
        if (operations.length === 0) return
        const before = doc
        setAssistantUndo(before)
        let openTarget = null
        let selectTarget = null
        for (const op of operations) {
          if (op?.op === 'select') selectTarget = op.cardId
          if (op?.op === 'open') {
            const card = board.cards.find((item) => item.id === op.cardId)
            if (card !== undefined && card.kind === 'board' && card.boardId !== ''
              && doc.boards.some((item) => item.id === card.boardId)) openTarget = card.boardId
          }
        }
        setDoc((previous) => {
          if (previous === null) return previous
          const active = previous.activeBoardId
          let changed = false
          const boards = previous.boards.map((item) => {
            if (item.id !== active) return item
            let cards = item.cards
            let edges = item.edges
            let view = item.view
            const replace = (id, patch) => {
              const index = cards.findIndex((card) => card.id === id)
              if (index < 0) return
              const next = cards.slice()
              next[index] = { ...next[index], ...patch }
              cards = next
              changed = true
            }
            for (const op of operations) {
              if (op === null || typeof op !== 'object') continue
              if (op.op === 'view') {
                view = {
                  x: Math.max(-100000, Math.min(100000, Number(op.x) || 0)),
                  y: Math.max(-100000, Math.min(100000, Number(op.y) || 0)),
                  zoom: Math.max(0.25, Math.min(2, Number(op.zoom) || 1)),
                }
                changed = true
              } else if (op.op === 'zoom') {
                view = { ...view, zoom: Math.max(0.25, Math.min(2, Number(op.zoom) || view.zoom)) }
                changed = true
              } else if (op.op === 'move') {
                const x = Number(op.x)
                const y = Number(op.y)
                if (Number.isFinite(x) && Number.isFinite(y)) replace(op.cardId, { x, y })
              } else if (op.op === 'moveRelative') {
                const card = cards.find((item) => item.id === op.cardId)
                if (card !== undefined) {
                  const dx = Math.max(-5000, Math.min(5000, Number(op.dx) || 0))
                  const dy = Math.max(-5000, Math.min(5000, Number(op.dy) || 0))
                  replace(op.cardId, { x: card.x + dx, y: card.y + dy })
                }
              } else if (op.op === 'color') {
                const colors = new Set(['white', 'yellow', 'orange', 'green', 'blue', 'purple', 'pink', 'gray'])
                const card = cards.find((item) => item.id === op.cardId)
                if (card !== undefined) {
                  if (card.kind === 'board' && (op.color === 'white' || BOX_COLORS.includes(op.color))) {
                    replace(op.cardId, { color: op.color === 'white' ? 'gray' : op.color })
                  } else if (card.kind !== 'board' && colors.has(op.color)) {
                    replace(op.cardId, { color: op.color })
                  }
                }
              } else if (op.op === 'connect') {
                const from = cards.find((item) => item.id === op.from)
                const to = cards.find((item) => item.id === op.to)
                if (from !== undefined && to !== undefined && from.id !== to.id
                  && !edges.some((edge) => (edge.from === from.id && edge.to === to.id)
                    || (edge.from === to.id && edge.to === from.id))) {
                  edges = [...edges, {
                    id: uid('e'), from: from.id, to: to.id,
                    color: '#8a919c', width: 2, arrow: 'end', curve: 'curved', dashed: false,
                  }]
                  changed = true
                }
              }
            }
            if (!changed) return item
            return { ...item, cards, edges, view }
          })
          if (!changed && openTarget === null) return previous
          return { ...previous, boards, ...(openTarget === null ? {} : { activeBoardId: openTarget }) }
        })
        if (openTarget !== null) {
          clearTransient()
          setSelectedCardId(null)
        } else if (selectTarget !== null) {
          setSelectedCardId(selectTarget)
        }
      }, [board, clearTransient, doc])

      const applyLayout = useCallback((kind) => {
        if (doc === null || board === null) return ''
        const snapshots = layoutSnapshotsRef.current
        const finish = (reply) => {
          setNotice(reply)
          setAssistantReply(reply)
          setTidyMode(kind === 'restore' ? '' : kind)
          return reply
        }
        if (kind === 'restore') {
          const snap = snapshots.get(board.id)
          if (snap === undefined) return finish('还没有可还原的摆放。')
          setAssistantUndo(doc)
          setDoc((previous) => {
            if (previous === null) return previous
            const saved = new Map(snap.cards.map((card) => [card.id, card]))
            return {
              ...previous,
              boards: previous.boards.map((item) => item.id !== board.id ? item : {
                ...item,
                cards: item.cards.map((card) => {
                  const prior = saved.get(card.id)
                  return prior === undefined ? card : { ...card, x: prior.x, y: prior.y }
                }),
                groups: snap.groups.map((group) => ({ ...group, cardIds: [...group.cardIds] })),
                view: snap.view,
              }),
            }
          })
          snapshots.delete(board.id)
          setLayoutMarked('')
          return finish('已还原整理前的摆放。')
        }
        const notes = board.cards.filter((card) => card.kind === 'note')
        const boxes = board.cards.filter((card) => card.kind === 'board')
        if (notes.length + boxes.length < 2) return finish('这一层还没有可排的卡片。')
        const palette = ['blue', 'green', 'orange', 'purple', 'pink', 'yellow', 'gray']
        const fit = (width) => ({
          x: 24,
          y: 24,
          zoom: Math.max(0.35, Math.min(1, Math.round(1280 / Math.max(1280, width) * 100) / 100)),
        })
        let positions = new Map()
        let groups = []
        let reply = ''
        let width = 1280
        if (kind === 'catalog') {
          const buckets = new Map()
          for (const card of notes) {
            const title = String(card.source?.loc || '').trim() || '未分章'
            if (!buckets.has(title)) buckets.set(title, [])
            buckets.get(title).push(card)
          }
          const chapters = [...buckets.entries()].map(([title, items]) => ({
            title,
            items: items.slice().sort((a, b) => a.y - b.y || a.x - b.x),
            x: Math.min(...items.map((card) => card.x)),
          })).sort((a, b) => a.x - b.x || a.title.localeCompare(b.title, 'zh'))
          let x = 48
          let boxX = 48
          let originY = 48
          for (const card of boxes.slice().sort((a, b) => a.x - b.x)) {
            const size = cardSize(card)
            positions.set(card.id, { x: boxX, y: 36 })
            boxX += size.w + 28
            originY = Math.max(originY, 36 + size.h + 48)
          }
          chapters.forEach((chapter, index) => {
            const chunks = []
            for (let start = 0; start < chapter.items.length; start += 160) chunks.push(chapter.items.slice(start, start + 160))
            chunks.forEach((chunk, chunkIndex) => {
              let y = originY
              let colX = x
              let colW = 280
              let count = 0
              const ids = []
              for (const card of chunk) {
                const size = cardSize(card)
                if (count >= 8) {
                  colX += colW + 24
                  y = originY
                  count = 0
                  colW = 280
                }
                positions.set(card.id, { x: Math.round(colX), y: Math.round(y) })
                ids.push(card.id)
                y += size.h + 18
                colW = Math.max(colW, size.w)
                count += 1
              }
              groups.push({
                id: uid('g'),
                title: (chunks.length > 1 ? `${chapter.title} ${chunkIndex + 1}` : chapter.title).slice(0, 80),
                color: palette[index % palette.length],
                cardIds: ids,
                parentId: '',
              })
              x = colX + colW + 72
            })
          })
          width = x
          const named = chapters.filter((chapter) => chapter.title !== '未分章').length
          reply = named === 0
            ? '这些卡片还没有章节，已排成一组。整理菜单里可以还原。'
            : `已按 ${named} 个章节排开。整理菜单里可以还原。`
        } else if (kind === 'tree') {
          const questions = notes.filter((card) => card.type === 'question')
          if (questions.length === 0) return finish('这一层还没有标过的问题。点卡片右上角的问号，或在微信读书里写成 1、1-1。')
          const byId = new Map(questions.map((card) => [card.id, card]))
          const hung = new Map()
          for (const edge of board.edges) {
            if (edge.rel !== 'answers') continue
            if (byId.has(edge.from) && byId.has(edge.to) && edge.from !== edge.to) hung.set(edge.from, edge.to)
          }
          const childMap = new Map()
          for (const card of questions) {
            const stored = byId.has(card.parentQuestionId) && card.parentQuestionId !== card.id ? card.parentQuestionId : ''
            const parent = stored || hung.get(card.id) || ''
            if (parent === card.id) continue
            if (!childMap.has(parent)) childMap.set(parent, [])
            childMap.get(parent).push(card)
          }
          for (const list of childMap.values()) list.sort((a, b) => a.y - b.y || a.x - b.x)
          const answers = new Map()
          for (const edge of board.edges) {
            if (edge.rel !== 'answers' && edge.rel !== 'supports') continue
            const questionId = byId.has(edge.to) ? edge.to : byId.has(edge.from) ? edge.from : ''
            const otherId = questionId === edge.to ? edge.from : edge.to
            if (questionId === '' || byId.has(otherId)) continue
            const other = notes.find((card) => card.id === otherId)
            if (other === undefined) continue
            if (!answers.has(questionId)) answers.set(questionId, [])
            answers.get(questionId).push(other)
          }
          const seen = new Set()
          const place = (card, x, y, depth, color, parentGroupId) => {
            if (seen.has(card.id) || depth > 8) return y
            seen.add(card.id)
            const size = cardSize(card)
            positions.set(card.id, { x: Math.round(x), y: Math.round(y) })
            const ids = [card.id]
            let answerY = y + size.h + 16
            for (const answer of answers.get(card.id) || []) {
              if (positions.has(answer.id)) continue
              const answerSize = cardSize(answer)
              positions.set(answer.id, { x: Math.round(x), y: Math.round(answerY) })
              ids.push(answer.id)
              answerY += answerSize.h + 16
            }
            const groupId = uid('g')
            let childY = y
            for (const child of childMap.get(card.id) || []) {
              childY = place(child, x + size.w + 96, childY, depth + 1, color, depth < 3 ? groupId : '') + 32
            }
            groups.push({
              id: groupId,
              title: (card.title || '问题').slice(0, 80),
              color,
              cardIds: ids.slice(0, 180),
              parentId: parentGroupId,
            })
            return Math.max(answerY - 16, childY - 32, y + size.h)
          }
          let y = 48
          let linked = 0
          ;(childMap.get('') || []).forEach((card, index) => {
            if ((childMap.get(card.id) || []).length > 0) linked += 1
            y = place(card, 48, y, 1, palette[index % palette.length], '') + 56
          })
          let maxX = 480
          for (const spot of positions.values()) maxX = Math.max(maxX, spot.x + 320)
          width = Math.max(480, maxX)
          const buckets = new Map()
          for (const card of questions) {
            const kindName = card.questionKind || 'what'
            if (!buckets.has(kindName)) buckets.set(kindName, [])
            buckets.get(kindName).push(card)
          }
          const kindOrder = ['what', 'why', 'how', 'whether', '']
          const kindTitle = { what: '是什么', why: '为什么', how: '怎么做', whether: '要不要', '': '其他问题' }
          const kindColor = { what: 'blue', why: 'orange', how: 'green', whether: 'purple', '': 'gray' }
          if (linked === 0) {
            positions = new Map()
            groups = []
            let x = 48
            kindOrder.filter((name) => buckets.has(name)).forEach((name) => {
              const items = buckets.get(name).slice().sort((a, b) => a.y - b.y || a.x - b.x)
              let y = 48
              let colW = 280
              const ids = []
              for (const card of items.slice(0, 160)) {
                const size = cardSize(card)
                positions.set(card.id, { x: Math.round(x), y: Math.round(y) })
                ids.push(card.id)
                y += size.h + 18
                colW = Math.max(colW, size.w)
              }
              groups.push({ id: uid('g'), title: kindTitle[name], color: kindColor[name], cardIds: ids, parentId: '' })
              x += colW + 72
            })
            width = x
          }
          reply = linked === 0
            ? `认出 ${questions.length} 个问题，先按是什么、为什么、怎么做、要不要分开。上下级还要你来挂。`
            : `已按问题树排开 ${questions.length} 个问题。侧栏里可以还原。`
        } else {
          const ordered = [...boxes, ...notes].sort((a, b) => {
            if (a.kind !== b.kind) return a.kind === 'board' ? -1 : 1
            return a.y - b.y || a.x - b.x
          })
          let x = 48
          let y = 48
          let rowH = 0
          for (const card of ordered) {
            const size = cardSize(card)
            if (x > 48 && x + size.w > 1608) {
              x = 48
              y += rowH + 28
              rowH = 0
            }
            positions.set(card.id, { x: Math.round(x), y: Math.round(y) })
            x += size.w + 28
            width = Math.max(width, x)
            rowH = Math.max(rowH, size.h)
          }
          reply = `已规整排开 ${ordered.length} 张。整理菜单里可以还原。`
        }
        if (!snapshots.has(board.id)) {
          snapshots.set(board.id, {
            cards: board.cards.map((card) => ({ id: card.id, x: card.x, y: card.y })),
            groups: (board.groups || []).map((group) => ({ ...group, cardIds: [...group.cardIds] })),
            view: { ...board.view },
          })
          setLayoutMarked(board.id)
        }
        const view = fit(width)
        setAssistantUndo(doc)
        setDoc((previous) => {
          if (previous === null) return previous
          return {
            ...previous,
            boards: previous.boards.map((item) => item.id !== board.id ? item : {
              ...item,
              cards: item.cards.map((card) => {
                const next = positions.get(card.id)
                return next === undefined ? card : { ...card, x: next.x, y: next.y }
              }),
              groups,
              view,
            }),
          }
        })
        return finish(reply)
      }, [board, doc])

      const runAssistant = useCallback(async (input) => {
        if (doc === null || board === null) return
        const text = String(input === undefined ? assistantText : input).trim()
        if (text === '' || assistantBusy) return
        setAssistantError('')
        setAssistantReply('')
        const layoutText = text.replace(/[。！？!?]+$/g, '').replace(/^(请|帮我|帮忙|麻烦你?)/, '').trim()
        const layoutKind = /^(?:按书籍目录|按目录|按章节|按书的目录)(?:整理|排开|排一下|看看|梳理)?$/.test(layoutText)
          ? 'catalog'
          : /^(?:按问题树|问题树|按问题)(?:整理|梳理|排一下|看看)?$/.test(layoutText)
            ? 'tree'
            : /^(?:还原|还原摆放|还原整理|撤销整理)$/.test(layoutText)
              ? 'restore'
              : /^(?:规整|规整排列|排得规整|按规整)(?:整理|排开|排一下)?$/.test(layoutText)
                || /^(?:把)?(?:选中的|这些|选中|全部|所有|这一层|当前)?(?:卡片|盒子|卡片和盒子)?(?:整理|排齐|排整齐|排一下|重新排列|排成网格|自动摆盘)(?:一下|全部|所有|卡片|盒子|卡片和盒子|白板|这一层)?$/.test(layoutText)
                ? 'grid'
                : null
        if (layoutKind !== null) {
          const reply = applyLayout(layoutKind)
          setAssistantText('')
          return reply
        }
        const local = parseLocalCommand(text)
        if (local.handled) {
          if (local.undo) {
            if (assistantUndo === null) {
              setAssistantReply('还没有可撤销的语音调整。')
            } else {
              setDoc(assistantUndo)
              setAssistantUndo(null)
              setAssistantReply('已撤销上一条调整。')
              setAssistantError('')
            }
            setAssistantText('')
            return
          }
          if (local.clearSelection) setSelectedCardId(null)
          applyAssistantPlan({ reply: local.reply, operations: local.operations ?? [] })
          setAssistantText('')
          return local.reply
        }
        setAssistantBusy(true)
        try {
          const rect = canvasRef.current?.getBoundingClientRect?.()
          const response = await fetch(ASSISTANT_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              text,
              board: {
                title: board.title,
                view: board.view,
                viewport: { width: rect?.width || 900, height: rect?.height || 700 },
                selectedCardId,
                cards: board.cards.map((card) => {
                  const size = cardSize(card)
                  return { id: card.id, kind: card.kind, title: card.title, x: card.x, y: card.y, w: size.w, h: size.h }
                }),
              },
            }),
          })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok === false) {
            if (response.status === 401 || response.status === 404) {
              setAssistantError('白板助手服务还没加载，重启一次 DSH 再试；固定说法仍可直接输入。')
            } else if (data?.error === 'model-unavailable') {
              setAssistantError('模型暂时不可用，可以先用固定说法：放大、把 A 移到 B 右边、把 A 改成黄色。')
            } else {
              setAssistantError(data?.message || '模型没理解成功，再说一次或换一种说法。')
            }
            return
          }
          applyAssistantPlan(data)
          setAssistantText('')
        } catch (_) {
          setAssistantError('暂时连不上白板助手，请稍后再试。')
        } finally {
          setAssistantBusy(false)
        }
      }, [applyAssistantPlan, applyLayout, assistantBusy, assistantText, assistantUndo, board, canvasRef, doc, parseLocalCommand, selectedCardId])

      const loadSpeechStatus = useCallback(async () => {
        setSpeechLoading(true)
        try {
          const response = await fetch(SPEECH_API, { headers: { accept: 'application/json' }, cache: 'no-store' })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok === false) {
            setSpeechCatalog(null)
            setSpeechError(response.status === 401 || response.status === 404
              ? '语音服务还没加载，重启一次 DSH；也可以直接输入指令。'
              : '语音组件暂时不可用，可以直接输入指令。')
            return
          }
          setSpeechCatalog(data)
          setSpeechError(Array.isArray(data.providers) && data.providers.length > 0
            ? ''
            : '没有可用的本地语音识别器，可以直接输入指令。')
        } catch (_) {
          setSpeechCatalog(null)
          setSpeechError('语音组件暂时不可用，可以直接输入指令。')
        } finally {
          setSpeechLoading(false)
        }
      }, [])

      const prepareSpeech = useCallback(async () => {
        if (speechProvider === null) return
        setSpeechPreparing(true)
        setSpeechError('')
        try {
          const response = await fetch(SPEECH_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'prepare', providerId: speechProvider.id }),
          })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok === false) {
            setSpeechError(response.status === 401 || response.status === 404
              ? '语音服务还没加载，重启一次 DSH 后重试。'
              : '语音模型准备失败，可以稍后重试。')
            return
          }
          setSpeechCatalog(data)
        } catch (_) {
          setSpeechError('语音模型准备失败，可以稍后重试。')
        } finally {
          setSpeechPreparing(false)
        }
      }, [speechProvider])

      const undoAssistant = useCallback(() => {
        if (assistantUndo === null) return
        setDoc(assistantUndo)
        setAssistantUndo(null)
        setAssistantReply('已撤销上一条调整。')
        setAssistantError('')
      }, [assistantUndo])

      const startRecording = useCallback(async () => {
        if (recording || transcribing || assistantBusy) return
        if (!speechReady) {
          setAssistantError('先准备本地语音模型，或者直接输入指令。')
          return
        }
        setAssistantError('')
        const capture = new MicRecording()
        recordingRef.current = capture
        try {
          await capture.start()
          setRecording(true)
          setRecordingSeconds(0)
          window.clearInterval(recordingTimerRef.current)
          recordingTimerRef.current = window.setInterval(() => {
            setRecordingSeconds((seconds) => seconds + 1)
          }, 1000)
        } catch (error) {
          if (recordingRef.current === capture) recordingRef.current = null
          void capture.dispose()
          const reason = error instanceof Error ? error.message : ''
          if (reason !== 'cancelled') {
            setAssistantError(reason === 'permission'
              ? '麦克风权限被拒绝，请在系统设置里允许后重试。'
              : reason === 'device-missing'
                ? '没有找到麦克风。'
                : '当前环境无法录音，可以直接输入指令。')
          }
        }
      }, [assistantBusy, recording, speechReady, transcribing])

      const stopRecording = useCallback(async () => {
        const capture = recordingRef.current
        if (capture === null) return
        recordingRef.current = null
        window.clearInterval(recordingTimerRef.current)
        setRecording(false)
        setRecordingSeconds(0)
        setTranscribing(true)
        setAssistantError('')
        try {
          const wave = await capture.stop(60)
          const response = await fetch(SPEECH_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              action: 'transcribe',
              audioBase64: audioBase64(wave),
              providerId: speechProvider?.id,
              language: speechCatalog?.selection?.language,
            }),
          })
          const data = await response.json().catch(() => null)
          if (!response.ok || data?.ok === false) {
            setAssistantError(data?.message || '语音识别失败，可以直接输入指令。')
            return
          }
          const text = String(data.text || '').trim()
          if (text === '') {
            setAssistantError('没有听清，再说一次或直接输入。')
            return
          }
          setAssistantText(text)
          setTranscribing(false)
          await runAssistant(text)
        } catch (error) {
          setAssistantError(error instanceof Error && error.message === 'empty'
            ? '没有录到声音。'
            : '语音识别失败，可以直接输入指令。')
        } finally {
          setTranscribing(false)
        }
      }, [runAssistant, speechCatalog, speechProvider])

      const toggleRecording = useCallback(async () => {
        if (recording) await stopRecording()
        else await startRecording()
      }, [recording, startRecording, stopRecording])

      const closeAssistant = useCallback(() => {
        setAssistantOpen(false)
        window.clearInterval(recordingTimerRef.current)
        const capture = recordingRef.current
        recordingRef.current = null
        if (capture !== null) void capture.dispose()
        setRecording(false)
        setRecordingSeconds(0)
      }, [])

      const toggleAssistant = useCallback(() => {
        if (assistantOpen) {
          closeAssistant()
          return
        }
        setAssistantOpen(true)
        setAssistantError('')
        setAssistantReply('')
        if (speechCatalog === null && !speechLoading) void loadSpeechStatus()
      }, [assistantOpen, closeAssistant, loadSpeechStatus, speechCatalog, speechLoading])

      useEffect(() => {
        if (!assistantOpen || speechCatalog === null) return undefined
        if (!['downloading', 'checking', 'loading', 'waking', 'cancelling'].includes(speechPhase)) return undefined
        const timer = window.setTimeout(() => { void loadSpeechStatus() }, 1200)
        return () => window.clearTimeout(timer)
      }, [assistantOpen, loadSpeechStatus, speechCatalog, speechPhase])

      useEffect(() => {
        if (recording && recordingSeconds >= 60) void stopRecording()
      }, [recording, recordingSeconds, stopRecording])

      useEffect(() => () => {
        window.clearInterval(recordingTimerRef.current)
        const capture = recordingRef.current
        recordingRef.current = null
        if (capture !== null) void capture.dispose()
      }, [])

      const cancelLinkDrag = useCallback(() => {
        linkDragRef.current = null
        setLinkPreview(null)
      }, [])

      useEffect(() => {
        if (menu === null && !moreOpen && !createOpen) return undefined
        const closeOutside = (event) => {
          const target = event.target
          if (target && typeof target.closest === 'function') {
            if (target.closest('.dsh-inkboard-menu') !== null) return
            if (target.closest('.dsh-inkboard-more') !== null) return
            if (target.closest('.dsh-inkboard-more.is-create') !== null) return
          }
          setMenu(null)
          setMoreOpen(false)
          setCreateOpen(false)
        }
        window.addEventListener('pointerdown', closeOutside, true)
        return () => window.removeEventListener('pointerdown', closeOutside, true)
      }, [menu, moreOpen, createOpen])

      useEffect(() => {
        const onKey = (event) => {
          if (event.code === 'Space') {
            const active = document.activeElement
            const typing = active !== null && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable === true)
            if (!typing && boardArmedRef.current) {
              event.preventDefault()
              if (!event.repeat) {
                spaceHeldRef.current = true
                setSpaceHeld(true)
              }
            }
            return
          }
          const target = event.target
          try {
            if (rootRef.current !== null && target && !rootRef.current.contains(target)) return
          } catch (_) {
            // A non-Node target cannot be inside the board.
          }
          if (event.key === 'Escape' && importOpen) {
            setImportOpen(false)
            return
          }
          if (event.key === 'Escape' && changelogOpen) {
            setChangelogOpen(false)
            return
          }
          if (event.key === 'Escape' && assistantOpen) {
            closeAssistant()
            return
          }
          const tag = target && target.tagName ? target.tagName : ''
          const editing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (target && target.isContentEditable === true)
          if (event.key === 'Escape') {
            if (tagPicker !== null) {
              setTagPicker(null)
              return
            }
            if (tagsOpen) {
              setTagsOpen(false)
              return
            }
            if (exportOpen) {
              setExportOpen(false)
              return
            }
            if (menu !== null) {
              setMenu(null)
              return
            }
            if (linkDragRef.current !== null) {
              cancelLinkDrag()
              return
            }
            if (editing) {
              target.blur()
              return
            }
            if (presentOn) {
              exitPresent()
              return
            }
            setSelectedCardId(null)
            setSelectedIds([])
            setSelectedGroupId(null)
            setSelectedEdgeId(null)
            setSelectedStrokeId(null)
            setMode('select')
            setDrawOn(false)
            setLinkFrom(null)
            setConnectHint('')
            return
          }
          if ((event.key === 'Delete' || event.key === 'Backspace') && !editing) {
            if (selectedGroupId !== null && selectedCardId === null && selectedIds.length === 0) {
              event.preventDefault()
              updateBoard((current) => ({
                ...current,
                groups: (current.groups || [])
                  .filter((group) => group.id !== selectedGroupId)
                  .map((group) => (group.parentId === selectedGroupId ? { ...group, parentId: '' } : group)),
              }))
              setSelectedGroupId(null)
              return
            }
            if (selectedIds.length > 1 || selectedCardId !== null) {
              event.preventDefault()
              removeSelected()
            } else if (selectedEdgeId !== null) {
              event.preventDefault()
              removeEdge(selectedEdgeId)
            } else if (selectedStrokeId !== null) {
              event.preventDefault()
              updateBoard((current) => ({ ...current, strokes: (current.strokes || []).filter((stroke) => stroke.id !== selectedStrokeId) }))
              setSelectedStrokeId(null)
            } else if (selectedFigureId !== null) {
              event.preventDefault()
              updateBoard((current) => ({ ...current, figures: (current.figures || []).filter((item) => item.id !== selectedFigureId) }))
              setSelectedFigureId(null)
            }
          }
        }
        const onKeyUp = (event) => {
          if (event.code !== 'Space') return
          spaceHeldRef.current = false
          setSpaceHeld(false)
        }
        const onBlur = () => {
          spaceHeldRef.current = false
          setSpaceHeld(false)
        }
        window.addEventListener('keydown', onKey)
        window.addEventListener('keyup', onKeyUp)
        window.addEventListener('blur', onBlur)
        return () => {
          window.removeEventListener('keydown', onKey)
          window.removeEventListener('keyup', onKeyUp)
          window.removeEventListener('blur', onBlur)
        }
      }, [assistantOpen, cancelLinkDrag, changelogOpen, closeAssistant, exitPresent, exportOpen, importOpen, menu, presentOn, removeSelected, selectedCardId, selectedEdgeId, selectedFigureId, selectedGroupId, selectedIds, selectedStrokeId, removeEdge, tagPicker, tagsOpen, updateBoard])

      useEffect(() => {
        const element = canvasRef.current
        if (element === null || board === null) return undefined
        const live = { x: view.x, y: view.y, zoom: view.zoom }
        let commitTimer = null
        const commit = () => {
          commitTimer = null
          updateView({ x: live.x, y: live.y, zoom: live.zoom })
        }
        const scheduleCommit = () => {
          if (commitTimer !== null) clearTimeout(commitTimer)
          commitTimer = setTimeout(commit, 140)
        }
        const onWheel = (event) => {
          if (event.target && typeof event.target.closest === 'function'
            && (event.target.closest('.dsh-inkboard-line-toolbar') !== null
              || event.target.closest('.dsh-inkboard-inline-editor') !== null
              || event.target.closest('.dsh-inkboard-menu-backdrop') !== null
              || event.target.closest('.dsh-inkboard-menu') !== null
              || event.target.closest('.dsh-inkboard-assistant') !== null)) return
          event.preventDefault()
          const rect = element.getBoundingClientRect()
          if (event.ctrlKey || event.metaKey) {
            const factor = Math.exp(-event.deltaY * 0.0015)
            const nextZoom = clamp(live.zoom * factor, 0.35, 2.5)
            const pointerX = event.clientX - rect.left
            const pointerY = event.clientY - rect.top
            const worldX = (pointerX - live.x) / live.zoom
            const worldY = (pointerY - live.y) / live.zoom
            live.zoom = nextZoom
            live.x = pointerX - worldX * nextZoom
            live.y = pointerY - worldY * nextZoom
          } else {
            live.x -= event.deltaX
            live.y -= event.deltaY
          }
          paintWorld(live.x, live.y, live.zoom)
          scheduleCommit()
        }
        element.addEventListener('wheel', onWheel, { passive: false })
        return () => {
          element.removeEventListener('wheel', onWheel)
          if (commitTimer !== null) {
            clearTimeout(commitTimer)
            commit()
          }
        }
      }, [board, view.x, view.y, view.zoom, updateView, paintWorld])

      const screenToWorld = useCallback((clientX, clientY) => {
        const element = canvasRef.current
        if (element === null) return { x: 0, y: 0 }
        const rect = element.getBoundingClientRect()
        return {
          x: (clientX - rect.left - view.x) / view.zoom,
          y: (clientY - rect.top - view.y) / view.zoom,
        }
      }, [view.x, view.y, view.zoom])

      const addQuestion = useCallback((parentId) => {
        if (board === null) return
        const element = canvasRef.current
        const rect = element === null ? { left: 80, top: 80, width: 640, height: 480 } : element.getBoundingClientRect()
        const point = screenToWorld(rect.left + rect.width / 2, rect.top + 96)
        const card = {
          id: uid('c'),
          title: '',
          body: '',
          color: 'white',
          type: 'question',
          questionLevel: parentId ? 'specific' : 'basic',
          parentQuestionId: parentId || '',
          x: Math.round(point.x - NOTE_W / 2),
          y: Math.round(point.y - NOTE_H / 2),
          w: NOTE_W,
          h: NOTE_H,
        }
        updateBoard((current) => ({ ...current, cards: [...current.cards, card] }))
        setEditingCardId(card.id)
        setInlineFocus(null)
        setEditingDraft('')
        setSelectedCardId(card.id)
        setSelectedFigureId(null)
        setQuestionsOpen(true)
      }, [board, screenToWorld, updateBoard])

      const boardPathOf = useCallback((boardId) => {
        if (doc === null) return ''
        const byId = new Map(doc.boards.map((item) => [item.id, item]))
        const parts = []
        let cursor = byId.get(boardId)
        const seen = new Set()
        while (cursor !== undefined && !seen.has(cursor.id)) {
          seen.add(cursor.id)
          parts.unshift(cursor.title || t('untitledBoard'))
          cursor = cursor.parentId === null ? undefined : byId.get(cursor.parentId)
        }
        return parts.join(' / ')
      }, [doc, t])

      const mentionCandidates = useCallback((query) => {
        if (doc === null || editingCardId === null) return []
        const current = doc.boards.find((item) => item.id === doc.activeBoardId)
        const currentBoardId = current === undefined ? '' : current.id
        const q = normalizeCommandName(query)
        const results = []
        for (const item of doc.boards) {
          for (const card of item.cards) {
            if (card.id === editingCardId) continue
            const title = card.title || card.body.split('\n')[0] || ''
            if (q !== '' && !normalizeCommandName(title).includes(q)) continue
            results.push({ card, boardId: item.id, path: boardPathOf(item.id), sameBoard: item.id === currentBoardId })
          }
        }
        results.sort((a, b) => (a.sameBoard === b.sameBoard ? 0 : a.sameBoard ? -1 : 1))
        return results.slice(0, 10)
      }, [doc, editingCardId, boardPathOf])

      const acceptMention = useCallback((entry) => {
        const edit = editingCardId
        const target = entry === null || entry === undefined ? null : entry.card
        if (edit === null || target === null || doc === null) {
          setMention(null)
          return
        }
        const label = target.title || target.body.split('\n')[0] || t('untitled')
        const before = editingDraft.slice(0, mention.start)
        const after = editingDraft.slice(mention.end)
        const next = `${before}@${label} ${after.replace(/^ /, '')}`
        setEditingDraft(next.slice(0, 20300))
        setMention(null)
        setMentionActive(0)
        const caret = Math.min(next.length, before.length + label.length + 2)
        window.setTimeout(() => {
          const editor = inlineEditorRef.current
          if (editor === null) return
          try {
            editor.focus()
            editor.setSelectionRange(caret, caret)
          } catch (_) {}
        }, 0)
        setDoc((previous) => {
          if (previous === null) return previous
          const boards = previous.boards.map((item) => ({
            ...item,
            cards: item.cards.map((card) => {
              if (card.id === edit) {
                const mentions = Array.from(new Set([...(card.mentions || []), target.id])).slice(0, 100)
                return { ...card, ...splitInline(next), mentions }
              }
              if (card.id === target.id) {
                const mentions = Array.from(new Set([...(card.mentions || []), edit])).slice(0, 100)
                return { ...card, mentions }
              }
              return card
            }),
          }))
          const activeBoard = boards.find((item) => item.id === previous.activeBoardId)
          const targetBoard = boards.find((item) => item.id === entry.boardId)
          if (activeBoard !== undefined && targetBoard !== undefined && activeBoard.id === targetBoard.id) {
            const exists = activeBoard.edges.some((edge) =>
              (edge.from === edit && edge.to === target.id) || (edge.from === target.id && edge.to === edit))
            if (!exists) {
              const nextActive = {
                ...activeBoard,
                edges: [...activeBoard.edges, { id: uid('e'), from: edit, to: target.id, ...EDGE_DEFAULT }],
              }
              return { ...previous, boards: boards.map((item) => (item.id === activeBoard.id ? nextActive : item)) }
            }
          }
          return { ...previous, boards }
        })
      }, [doc, editingCardId, editingDraft, mention, t])

      const startInlineEdit = useCallback((card, focus) => {
        if (card === null || card === undefined) return
        titleEditRef.current = null
        setTitleEditId(null)
        setEditingCardId(card.id)
        setInlineFocus(focus || null)
        setEditingDraft(card.body === '' ? card.title : `${card.title}\n${card.body}`)
        setSelectedCardId(null)
        setDetailsOpen(false)
        setSelectedEdgeId(null)
        setMenu(null)
        setMode('select')
        setLinkFrom(null)
        setConnectHint('')
      }, [])

      const finishInlineEdit = useCallback(() => {
        const id = editingCardId
        if (id === null) return
        const card = board === null ? undefined : board.cards.find((item) => item.id === id)
        setEditingCardId(null)
        setInlineFocus(null)
        setMention(null)
        setMentionActive(0)
        if (card !== undefined && card.kind === 'note' && editingDraft.trim() !== '') {
          const next = splitInline(editingDraft)
          const same = findReusableCards(doc, next.title, card.type || '')
            .find((item) => item.card.id !== id && item.card.title.trim() === next.title.trim() && (item.card.type || '') === (card.type || ''))
          if (same !== undefined) setReusePrompt({ newId: id, existingId: same.card.id, boardId: same.board.id })
        }
        if (editingDraft.trim() === '') {
          if (card !== undefined && card.kind === 'board' && card.boardId !== '') {
            const fallback = t('newBoxTitle')
            updateCard(id, { title: fallback })
            renameBoard(card.boardId, fallback)
          } else if (card !== undefined && card.kind === 'shape') {
            updateCard(id, { title: '', body: '' })
          } else {
            removeCard(id, false)
          }
        }
      }, [board, doc, editingCardId, editingDraft, removeCard, renameBoard, t, updateCard])

      const mentionQueryAt = (value, caret) => {
        const upTo = value.slice(0, caret)
        const atIndex = upTo.lastIndexOf('@')
        if (atIndex < 0) return null
        const before = atIndex === 0 ? '' : upTo[atIndex - 1]
        if (before !== '' && !/\s/.test(before)) return null
        const query = upTo.slice(atIndex + 1)
        if (/[\s@]/.test(query)) return null
        return { query, start: atIndex, end: caret }
      }

      const changeInline = useCallback((value) => {
        setEditingDraft(value.slice(0, 20300))
        if (editingCardId === null) return
        const card = board === null ? undefined : board.cards.find((item) => item.id === editingCardId)
        if (card !== undefined && card.kind === 'board' && card.boardId !== '') {
          const title = (value.split('\n')[0] || '').replace(/\s+$/, '').slice(0, 300)
          renameBoard(card.boardId, title)
          return
        }
        updateCard(editingCardId, splitInline(value))
        const editor = inlineEditorRef.current
        const caret = editor === null ? value.length : (editor.selectionStart ?? value.length)
        const hit = mentionQueryAt(value, caret)
        if (hit === null) {
          setMention(null)
          setMentionActive(0)
          return
        }
        setMention({ ...hit })
        setMentionActive(0)
      }, [board, editingCardId, renameBoard, updateCard])

      const finishTitleEdit = useCallback((cancel) => {
        const edit = titleEditRef.current
        if (edit === null) return
        titleEditRef.current = null
        setTitleEditId(null)
        if (cancel) return
        const card = board === null ? undefined : board.cards.find((item) => item.id === edit.id)
        if (card === undefined || card.kind !== 'board' || card.boardId === '') return
        const next = (edit.draft.trim() || t('newBoxTitle')).slice(0, 300)
        renameBoard(card.boardId, next)
      }, [board, renameBoard, t])

      const beginTitleEdit = useCallback((card) => {
        if (card === undefined || card === null || card.kind !== 'board' || card.boardId === '') return
        if (titleEditRef.current !== null) finishTitleEdit(false)
        if (editingCardId !== null) finishInlineEdit()
        const child = doc.boards.find((item) => item.id === card.boardId) || null
        const title = child === null ? card.title : child.title
        titleEditRef.current = { id: card.id, draft: title }
        setTitleEditId(card.id)
        setTitleDraft(title)
        setSelectedCardId(null)
        setSelectedEdgeId(null)
        setMenu(null)
      }, [doc, editingCardId, finishInlineEdit, finishTitleEdit])

      const changeTitle = useCallback((value) => {
        const next = value.slice(0, 300)
        setTitleDraft(next)
        if (titleEditRef.current !== null) titleEditRef.current.draft = next
      }, [])

      const createShapeAt = useCallback((point, shape, size, select = true) => {
        if (board === null || !SHAPES.includes(shape)) return
        const preset = size || SHAPE_SIZE[shape]
        const card = {
          id: uid('c'),
          kind: 'shape',
          boardId: '',
          shape,
          title: '',
          body: '',
          color: 'blue',
          x: Math.round(point.x - preset.w / 2),
          y: Math.round(point.y - preset.h / 2),
          w: preset.w,
          h: preset.h,
          mentions: [],
        }
        updateBoard((current) => ({ ...current, cards: [...current.cards, card] }))
        if (!select) return
        setSelectedCardId(card.id)
        setSelectedEdgeId(null)
        setEditingCardId(null)
        setMenu(null)
        setMode('select')
        setLinkFrom(null)
        setConnectHint('')
      }, [board, updateBoard])

      const offerReuse = useCallback((cardId, title, type) => {
        const trimmed = String(title || '').trim()
        if (trimmed === '' || doc === null) return
        const same = findReusableCards(doc, trimmed, type || '')
          .find((item) => item.card.id !== cardId && item.card.title.trim() === trimmed && (item.card.type || '') === (type || ''))
        if (same !== undefined) setReusePrompt({ newId: cardId, existingId: same.card.id, boardId: same.board.id })
      }, [doc])

      const acceptReuse = useCallback((useExisting) => {
        const prompt = reusePrompt
        setReusePrompt(null)
        if (prompt === null || !useExisting) return
        removeCard(prompt.newId, false)
        const home = doc === null ? null : doc.boards.find((item) => item.cards.some((card) => card.id === prompt.existingId))
        if (home !== null && home !== undefined && home.id !== doc.activeBoardId) {
          setDoc((previous) => previous === null ? previous : { ...previous, activeBoardId: home.id })
        }
        setSelectedCardId(prompt.existingId)
      }, [doc, removeCard, reusePrompt])

      const placeCardInSlot = useCallback((cardId, figureId, slotKey) => {
        if (board === null) return
        const card = board.cards.find((item) => item.id === cardId)
        if (card === undefined || card.kind === 'shape') return
        updateBoard((current) => ({
          ...current,
          figures: (current.figures || []).map((figure) => {
            if (figure.id !== figureId) {
              const slots = { ...figure.slots }
              for (const key of Object.keys(slots)) {
                if (slots[key].cardId === cardId) slots[key] = { ...slots[key], cardId: '' }
              }
              return { ...figure, slots }
            }
            const slots = { ...figure.slots }
            for (const key of Object.keys(slots)) {
              if (key === slotKey) slots[key] = { ...slots[key], cardId }
              else if (slots[key].cardId === cardId) slots[key] = { ...slots[key], cardId: '' }
            }
            return { ...figure, slots }
          }),
        }))
      }, [board, updateBoard])

      const addFigure = useCallback((template, libraryId) => {
        if (board === null || FIGURE_SLOTS[template] === undefined) return
        const preset = FIGURE_SIZE[template]
        const library = libraryId === undefined ? null : (doc.modelLibrary || []).find((item) => item.id === libraryId)
        const element = canvasRef.current
        const rect = element === null ? { left: 0, top: 0, width: 800, height: 600 } : element.getBoundingClientRect()
        const point = screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2)
        const slots = {}
        for (const key of FIGURE_SLOTS[template]) {
          const saved = library && library.slots ? library.slots[key] : null
          slots[key] = { label: saved ? saved.label : '', cardId: '' }
        }
        const figure = {
          id: uid('fig'),
          template,
          title: library ? library.title : '',
          x: Math.round(point.x - preset.w / 2),
          y: Math.round(point.y - preset.h / 2),
          w: preset.w,
          h: preset.h,
          slots,
        }
        updateBoard((current) => ({ ...current, figures: [...(current.figures || []), figure] }))
        setSelectedFigureId(null)
        setSelectedCardId(null)
        setSelectedStrokeId(null)
        setDrawTool('select')
        setShapeTool('')
      }, [board, doc, screenToWorld, updateBoard])

      const saveFigureToLibrary = useCallback((figure) => {
        if (figure === undefined) return
        const slots = {}
        for (const key of Object.keys(figure.slots)) slots[key] = { label: figure.slots[key].label || '' }
        const item = { id: uid('lib'), title: figure.title || t('modelTool'), template: figure.template, slots }
        setDoc((previous) => previous === null ? previous : {
          ...previous,
          modelLibrary: [...(previous.modelLibrary || []), item].slice(0, 100),
        })
      }, [t])

      const requestDecompose = useCallback(async () => {
        const text = decomposeText.trim()
        if (text === '') { setNotice(t('decomposeEmpty')); return }
        setDecomposeBusy(true)
        try {
          const response = await fetch(ASSISTANT_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ purpose: 'decompose', text: text.slice(0, 4000) }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload === null || payload.draft === undefined) {
            setNotice(payload && payload.error === 'model-unavailable' ? t('decomposeNeedModel') : t('imageFailed'))
            if (payload && payload.error === 'model-unavailable') setModelReady(false)
            return
          }
          setDecomposeDraft(payload.draft)
        } catch (_) {
          setNotice(t('imageFailed'))
        } finally {
          setDecomposeBusy(false)
        }
      }, [decomposeText, t])

      const confirmDecompose = useCallback(() => {
        const draft = decomposeDraft
        if (draft === null || board === null || doc === null) return
        const created = []
        const byTitle = new Map()
        for (const item of doc.boards) {
          for (const card of item.cards) {
            if (card.kind === 'shape') continue
            byTitle.set(`${card.type || ''}:${card.title.trim()}`, card)
          }
        }
        const cards = []
        const addOne = (spec) => {
          const title = String(spec.title || '').trim().slice(0, 300)
          if (title === '') return null
          const type = oneOf(spec.type, CARD_TYPES)
          const existing = byTitle.get(`${type}:${title}`)
          if (existing !== undefined) return existing.id
          const card = {
            id: uid('c'),
            kind: 'note',
            title,
            body: String(spec.body || '').slice(0, 20000),
            color: 'white',
            type,
            questionLevel: type === 'question' ? oneOf(spec.questionLevel, QUESTION_LEVELS) : '',
            parentQuestionId: '',
            modelLevel: type === 'model' ? oneOf(spec.modelLevel, MODEL_LEVELS) : '',
            facet: type === 'persuasion' ? oneOf(spec.facet, FACETS) : '',
            source: { title: String(spec.sourceTitle || '').slice(0, 200), loc: '' },
            x: 80 + (cards.length % 3) * 230,
            y: 80 + Math.floor(cards.length / 3) * 150,
            w: NOTE_W,
            h: NOTE_H,
            mentions: [],
            images: [],
          }
          cards.push(card)
          byTitle.set(`${type}:${title}`, card)
          created.push(card.id)
          return card.id
        }
        if (draft.question) addOne({ ...draft.question, type: 'question' })
        for (const item of draft.cards || []) addOne(item)
        const idOfTitle = (title, type) => {
          const found = byTitle.get(`${type || ''}:${String(title || '').trim()}`)
          return found === undefined ? '' : found.id
        }
        const edges = []
        for (const rel of draft.rels || []) {
          const from = idOfTitle(rel.from, rel.fromType)
          const to = idOfTitle(rel.to, rel.toType)
          if (from === '' || to === '' || from === to) continue
          edges.push({ id: uid('e'), from, to, rel: oneOf(rel.rel, RELS) || 'answers', ...EDGE_DEFAULT })
        }
        let figure = null
        if (FIGURE_SLOTS[draft.template]) {
          const preset = FIGURE_SIZE[draft.template]
          const slots = {}
          FIGURE_SLOTS[draft.template].forEach((key, index) => {
            const placed = (draft.slots || [])[index]
            slots[key] = { label: placed ? String(placed.label || '').slice(0, 80) : '', cardId: placed ? idOfTitle(placed.title, placed.type) : '' }
          })
          figure = { id: uid('fig'), template: draft.template, title: '', x: 80, y: 80, w: preset.w, h: preset.h, slots }
        }
        updateBoard((current) => ({
          ...current,
          cards: [...current.cards, ...cards],
          edges: [...current.edges, ...edges],
          figures: figure === null ? current.figures : [...(current.figures || []), figure],
        }))
        setDecomposeOpen(false)
        setDecomposeDraft(null)
        setDecomposeText('')
      }, [board, decomposeDraft, doc, updateBoard])

      const createCardAt = useCallback((point, extra) => {
        if (board === null) return
        const card = {
          id: uid('c'),
          title: '',
          body: '',
          color: 'white',
          x: Math.round(point.x - NOTE_W / 2 + (board.cards.length % 4) * 14),
          y: Math.round(point.y - NOTE_H / 2 + (board.cards.length % 4) * 14),
          w: NOTE_W,
          h: NOTE_H,
          ...(extra || {}),
        }
        updateBoard((current) => ({ ...current, cards: [...current.cards, card] }))
        setEditingCardId(card.id)
        setInlineFocus(null)
        setEditingDraft('')
        setSelectedCardId(null)
        setSelectedEdgeId(null)
        setMenu(null)
        setMode('select')
        setLinkFrom(null)
        setConnectHint('')
      }, [board, updateBoard])

      const focusCanvas = useCallback(() => {
        const element = canvasRef.current
        if (element === null) return
        try { element.focus({ preventScroll: true }) } catch (_) { element.focus() }
      }, [])

      const selectCard = useCallback((id, options) => {
        const active = document.activeElement
        if (active && active !== document.body && typeof active.blur === 'function'
          && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable === true)) {
          active.blur()
        }
        setSelectedCardId(id)
        setSelectedEdgeId(null)
        if (!options || options.details !== true) setDetailsOpen(false)
        else setDetailsOpen(true)
        focusCanvas()
        const root = rootRef.current
        if (root !== null && typeof root.focus === 'function') {
          try { root.focus({ preventScroll: true }) } catch (_) { root.focus() }
        }
      }, [focusCanvas])

      const addCardAt = useCallback((clientX, clientY) => {
        if (board === null) return
        const element = canvasRef.current
        const rect = element === null ? { left: 0, top: 0, width: 0, height: 0 } : element.getBoundingClientRect()
        const point = clientX === undefined || clientY === undefined
          ? screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2)
          : screenToWorld(clientX, clientY)
        createCardAt(point)
      }, [board, createCardAt, screenToWorld])

      const addNestedBox = useCallback(() => {
        const element = canvasRef.current
        if (element === null) return
        const rect = element.getBoundingClientRect()
        addNestedBoxAt(screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2))
      }, [addNestedBoxAt, screenToWorld])

      const onCanvasContextMenu = useCallback((event) => {
        if (presentOn) {
          event.preventDefault()
          return
        }
        if (event.target && typeof event.target.closest === 'function'
          && event.target.closest('[data-inkboard-card]') !== null) return
        event.preventDefault()
        const element = canvasRef.current
        if (element === null) return
        const rect = element.getBoundingClientRect()
        const left = clamp(event.clientX - rect.left, 6, Math.max(6, rect.width - 196))
        const top = clamp(event.clientY - rect.top, 6, Math.max(6, rect.height - 248))
        setMenu({ left, top, world: screenToWorld(event.clientX, event.clientY) })
        setSelectedEdgeId(null)
        setSelectedCardId(null)
      }, [presentOn, screenToWorld])

      const toggleConnect = useCallback(() => {
        if (mode === 'connect') {
          setMode('select')
          setLinkFrom(null)
          setConnectHint('')
          return
        }
        exitPresent()
        setMode('connect')
        setSelectedEdgeId(null)
        setLinkFrom(null)
        setConnectHint(t('connectPickStart'))
      }, [exitPresent, mode, t])

      const connectCards = useCallback((fromId, toId, rel) => {
        if (fromId === toId || board === null) return
        const named = oneOf(rel, RELS)
        const existing = board.edges.find((edge) =>
          (edge.from === fromId && edge.to === toId) || (edge.from === toId && edge.to === fromId))
        if (existing !== undefined) {
          if (named !== '' && existing.rel !== named) updateEdge(existing.id, { rel: named })
          setSelectedEdgeId(existing.id)
          setSelectedCardId(null)
          return
        }
        const edge = { id: uid('e'), from: fromId, to: toId, ...(named === '' ? {} : { rel: named }), ...EDGE_DEFAULT }
        updateBoard((current) => ({ ...current, edges: [...current.edges, edge] }))
        setSelectedEdgeId(edge.id)
        setSelectedCardId(null)
      }, [board, updateBoard, updateEdge])

      const hangQuestionUnder = useCallback((childId, parentId) => {
        if (board === null || childId === '' || parentId === '' || childId === parentId) return false
        const child = board.cards.find((item) => item.id === childId)
        const parent = board.cards.find((item) => item.id === parentId)
        if (child === undefined || parent === undefined) return false
        if (child.type !== 'question' || parent.type !== 'question') return false
        const seen = new Set([childId])
        let cursor = parent
        while (cursor !== undefined) {
          if (seen.has(cursor.id)) return false
          seen.add(cursor.id)
          cursor = board.cards.find((item) => item.id === cursor.parentQuestionId)
        }
        updateCard(childId, { parentQuestionId: parentId, questionLevel: child.questionLevel || 'specific' })
        const existing = board.edges.find((edge) =>
          (edge.from === childId && edge.to === parentId) || (edge.from === parentId && edge.to === childId))
        if (existing === undefined) {
          updateBoard((current) => ({
            ...current,
            edges: [...current.edges, { id: uid('e'), from: childId, to: parentId, rel: 'answers', ...EDGE_DEFAULT }],
          }))
        } else if (existing.rel !== 'answers' || existing.from !== childId) {
          updateEdge(existing.id, { from: childId, to: parentId, rel: 'answers' })
        }
        setNotice('已挂上。再点问题树，下级会排到右边。')
        return true
      }, [board, updateBoard, updateCard, updateEdge])

      const hangOnQuestion = useCallback((cardId, questionId) => {
        if (board === null || cardId === '' || questionId === '' || cardId === questionId) return
        const card = board.cards.find((item) => item.id === cardId)
        const question = doc === null ? undefined : doc.boards.flatMap((item) => item.cards).find((item) => item.id === questionId && item.type === 'question')
        if (card === undefined || question === undefined || card.kind === 'shape') return
        if (card.type === 'question') {
          hangQuestionUnder(cardId, questionId)
          return
        }
        connectCards(cardId, questionId, 'answers')
      }, [board, connectCards, doc, hangQuestionUnder, updateCard])

      const handleConnectClick = useCallback((cardId) => {
        if (linkFrom === null) {
          setLinkFrom(cardId)
          setSelectedCardId(cardId)
          setSelectedEdgeId(null)
          setConnectHint(t('connectPickEnd'))
          return
        }
        if (linkFrom === cardId) {
          setLinkFrom(null)
          setConnectHint(t('connectPickStart'))
          return
        }
        connectCards(linkFrom, cardId)
        setConnectHint(t('connectCreated'))
        setLinkFrom(null)
      }, [connectCards, linkFrom, t])

      const startLinkDrag = useCallback((event, card) => {
        if (event.button !== 0) return
        event.preventDefault()
        event.stopPropagation()
        linkDragRef.current = { fromId: card.id }
        setLinkPreview({
          fromId: card.id,
          point: screenToWorld(event.clientX, event.clientY),
          targetId: null,
        })
        setSelectedCardId(null)
        setSelectedEdgeId(null)
        setMenu(null)
        setConnectHint('')
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch (_) {}
      }, [screenToWorld])

      const boxUnderPointer = useCallback((clientX, clientY, skipIds) => {
        if (board === null) return null
        const point = screenToWorld(clientX, clientY)
        const skip = new Set(skipIds || [])
        let hit = null
        let area = Infinity
        for (const card of board.cards) {
          if (card.kind !== 'board' || card.boardId === '' || skip.has(card.id)) continue
          const box = cardBox(card)
          if (point.x < box.x || point.x > box.x + box.w || point.y < box.y || point.y > box.y + box.h) continue
          const size = box.w * box.h
          if (size < area) {
            hit = card
            area = size
          }
        }
        return hit
      }, [board, screenToWorld])

      const targetCardIdAt = useCallback((clientX, clientY, fromId) => {
        const element = document.elementFromPoint(clientX, clientY)
        const card = element !== null && element !== undefined && typeof element.closest === 'function'
          ? element.closest('[data-inkboard-card]')
          : null
        if (card === null) return null
        const id = card.getAttribute('data-inkboard-card')
        return id === null || id === fromId ? null : id
      }, [])

      const moveLinkDrag = useCallback((event) => {
        const drag = linkDragRef.current
        if (drag === null) return
        const point = screenToWorld(event.clientX, event.clientY)
        setLinkPreview({
          fromId: drag.fromId,
          point,
          targetId: targetCardIdAt(event.clientX, event.clientY, drag.fromId),
        })
      }, [screenToWorld, targetCardIdAt])

      const endLinkDrag = useCallback((event) => {
        const drag = linkDragRef.current
        linkDragRef.current = null
        setLinkPreview(null)
        if (drag === null) return
        const targetId = targetCardIdAt(event.clientX, event.clientY, drag.fromId)
        if (targetId !== null) {
          const from = board === null ? undefined : board.cards.find((card) => card.id === drag.fromId)
          const to = board === null ? undefined : board.cards.find((card) => card.id === targetId)
          if (from !== undefined && to !== undefined && from.type === 'question' && to.type === 'question') {
            hangQuestionUnder(drag.fromId, targetId)
          } else {
            const rel = to !== undefined && to.type === 'question' && from !== undefined && from.type !== 'question' ? 'answers' : ''
            connectCards(drag.fromId, targetId, rel)
          }
          setMode('select')
          setLinkFrom(null)
          setConnectHint('')
        }
      }, [board, connectCards, hangQuestionUnder, targetCardIdAt])

      const startCardDrag = useCallback((event, card) => {
        if (event.button !== 0) return
        if (event.target.closest('.dsh-inkboard-line-grip, .dsh-inkboard-card-details, .dsh-inkboard-tag') !== null) return
        event.stopPropagation()
        if (editingCardId === card.id) return
        if (mode === 'connect') {
          handleConnectClick(card.id)
          return
        }
        if (event.shiftKey) {
          setSelectedGroupId(null)
          setSelectedIds((current) => {
            const base = current.length > 0 ? current : (selectedCardId ? [selectedCardId] : [])
            return base.includes(card.id) ? base.filter((id) => id !== card.id) : [...base, card.id]
          })
          setSelectedCardId(card.id)
          return
        }
        const moving = selectedIds.includes(card.id) && selectedIds.length > 1 ? selectedIds : [card.id]
        const boxIds = moving.filter((id) => {
          const item = board === null ? undefined : board.cards.find((entry) => entry.id === id)
          return item !== undefined && item.kind === 'board' && item.boardId !== ''
        })
        const origins = moving.map((id) => {
          const item = board === null ? undefined : board.cards.find((entry) => entry.id === id)
          return { id, x: item ? item.x : card.x, y: item ? item.y : card.y }
        })
        dragRef.current = {
          id: card.id,
          ids: moving,
          startX: event.clientX,
          startY: event.clientY,
          origins,
          moved: false,
          boxIds,
        }
        setDraggingId(card.id)
        setSelectedGroupId(null)
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch (_) {}
      }, [board, editingCardId, handleConnectClick, mode, selectedCardId, selectedIds])

      const moveCardDrag = useCallback((event) => {
        const drag = dragRef.current
        if (drag === null) return
        const dx = (event.clientX - drag.startX) / view.zoom
        const dy = (event.clientY - drag.startY) / view.zoom
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true
        if (drag.moved) {
          const boxCard = boxUnderPointer(event.clientX, event.clientY, drag.ids || [drag.id])
          const nested = boxCard !== null && doc !== null
            && (drag.boxIds || []).some((id) => {
              const item = board === null ? undefined : board.cards.find((entry) => entry.id === id)
              return item !== undefined && boardSubtreeIds(doc.boards, item.boardId).has(boxCard.boardId)
            })
          setDropBoxId(boxCard !== null && !nested ? boxCard.id : null)
          const primary = (drag.origins || []).find((item) => item.id === drag.id) || { x: 0, y: 0 }
          const rawX = primary.x + dx
          const rawY = primary.y + dy
          const card = board === null ? undefined : board.cards.find((item) => item.id === drag.id)
          const snapped = card === undefined || event.altKey
            ? { x: Math.round(rawX), y: Math.round(rawY), guides: [] }
            : snapDrag(card, rawX, rawY, board.cards, view.zoom)
          const shiftX = snapped.x - primary.x
          const shiftY = snapped.y - primary.y
          const origins = drag.origins || [{ id: drag.id, x: primary.x, y: primary.y }]
          updateBoard((current) => ({
            ...current,
            cards: current.cards.map((item) => {
              const origin = origins.find((entry) => entry.id === item.id)
              if (origin === undefined) return item
              return { ...item, x: Math.round(origin.x + shiftX), y: Math.round(origin.y + shiftY) }
            }),
          }))
          setDragGuides(snapped.guides)
        }
      }, [board, boxUnderPointer, doc, updateBoard, view.zoom])

      const endCardDrag = useCallback((event) => {
        const drag = dragRef.current
        dragRef.current = null
        setDraggingId(null)
        setDragGuides([])
        setDropBoxId(null)
        if (drag !== null && drag.moved && event && event.clientX !== undefined) {
          const boxCard = boxUnderPointer(event.clientX, event.clientY, drag.ids || [drag.id])
          const nested = boxCard !== null && doc !== null
            && (drag.boxIds || []).some((id) => {
              const item = board === null ? undefined : board.cards.find((entry) => entry.id === id)
              return item !== undefined && boardSubtreeIds(doc.boards, item.boardId).has(boxCard.boardId)
            })
          if (boxCard !== null && !nested && moveCardsInto(drag.ids || [drag.id], boxCard.boardId)) return
          const hit = document.elementFromPoint(event.clientX, event.clientY)
          const slot = hit && typeof hit.closest === 'function' ? hit.closest('[data-inkboard-slot]') : null
          const questionHit = hit && typeof hit.closest === 'function' ? hit.closest('[data-inkboard-question]') : null
          if (slot !== null) placeCardInSlot(drag.id, slot.getAttribute('data-figure'), slot.getAttribute('data-slot'))
          else if (questionHit !== null) hangOnQuestion(drag.id, questionHit.getAttribute('data-inkboard-question'))
          else {
            const figureHit = hit && typeof hit.closest === 'function' ? hit.closest('.dsh-inkboard-figure') : null
            if (figureHit !== null) {
              updateBoard((current) => ({
                ...current,
                figures: (current.figures || []).map((figure) => {
                  const slots = { ...figure.slots }
                  let changed = false
                  for (const key of Object.keys(slots)) {
                    if (slots[key].cardId !== drag.id) continue
                    slots[key] = { ...slots[key], cardId: '' }
                    changed = true
                  }
                  return changed ? { ...figure, slots } : figure
                }),
              }))
            }
          }
        }
        if (drag !== null && drag.moved && board !== null && (drag.ids || [drag.id]).length === 1) {
          const cardId = drag.id
          updateBoard((current) => {
            const card = current.cards.find((item) => item.id === cardId)
            if (card === undefined) return current
            const box = cardBox(card)
            const cx = box.x + box.w / 2
            const cy = box.y + box.h / 2
            const next = (current.groups || []).map((group) => ({ ...group, cardIds: group.cardIds.slice() }))
            let host = null
            let hostDepth = -1
            for (const group of next) {
              const frame = groupBounds(group, current.cards.filter((item) => item.id !== cardId), next, 48)
              if (frame === null) continue
              if (cx < frame.x || cx > frame.x + frame.w || cy < frame.y || cy > frame.y + frame.h) continue
              const depth = groupDepth(next, group)
              if (depth > hostDepth) {
                host = group.id
                hostDepth = depth
              }
            }
            for (const group of next) group.cardIds = group.cardIds.filter((id) => id !== cardId)
            if (host !== null) {
              const target = next.find((group) => group.id === host)
              if (target !== undefined) target.cardIds.push(cardId)
            }
            return {
              ...current,
              groups: next.filter((group, _index, list) => group.cardIds.length > 0 || list.some((item) => item.parentId === group.id)),
            }
          })
        }
        setTagMark('')
        if (drag === null || drag.moved) return
        /* 单击只选中，不弹详情。详情由卡片上的按钮打开。 */
        setSelectedGroupId(null)
        selectCard(drag.id)
      }, [board, boxUnderPointer, doc, hangOnQuestion, moveCardsInto, placeCardInSlot, selectCard, updateBoard])

      const createGroup = useCallback(() => {
        if (board === null) return
        const ids = new Set([...selectedIds, selectedCardId].filter((id) => typeof id === 'string' && id !== ''))
        const groups = board.groups || []
        const chosen = board.cards.filter((card) => ids.has(card.id) && card.kind !== 'shape')
        const fullyInside = groups.filter((group) => {
          const cards = group.cardIds.filter((cardId) => board.cards.some((card) => card.id === cardId))
          return cards.length > 0 && cards.every((cardId) => ids.has(cardId))
        })
        const covered = new Set()
        for (const group of fullyInside) {
          for (const cardId of group.cardIds) covered.add(cardId)
        }
        const loose = chosen.filter((card) => !covered.has(card.id)).map((card) => card.id)
        const pieces = fullyInside.length + loose.length
        if (chosen.length < 2 || pieces < 2) return
        const deepest = fullyInside.reduce((max, group) => Math.max(max, groupDepth(groups, group)), 0)
        if (deepest >= 3) return
        const id = uid('g')
        const palette = ['blue', 'green', 'orange', 'purple', 'pink', 'yellow', 'gray']
        const color = palette[groups.length % palette.length]
        const inside = new Set(fullyInside.map((group) => group.id))
        updateBoard((current) => ({
          ...current,
          groups: [
            ...(current.groups || []).map((group) => inside.has(group.id)
              ? { ...group, parentId: id }
              : {
                ...group,
                cardIds: group.cardIds.filter((cardId) => !loose.includes(cardId)),
              }),
            { id, title: '', color, cardIds: loose, parentId: '' },
          ].filter((group, _index, list) => group.cardIds.length > 0 || list.some((item) => item.parentId === group.id)),
        }))
        setSelectedGroupId(id)
        setGroupEditId(id)
        setSelectedIds([])
        setSelectedCardId(null)
        setSelectedEdgeId(null)
      }, [board, selectedCardId, selectedIds, updateBoard])

      const mergeGroups = useCallback(() => {
        if (board === null) return
        const ids = Array.from(new Set([...selectedIds, selectedCardId].filter((id) => typeof id === 'string' && id !== '')))
        const chosen = board.cards.filter((card) => ids.includes(card.id) && card.kind !== 'shape')
        if (chosen.length < 2) return
        const chosenIds = chosen.map((card) => card.id)
        const hit = (board.groups || []).filter((group) => group.cardIds.some((cardId) => chosenIds.includes(cardId)))
        const keeper = hit.slice().sort((a, b) => b.cardIds.length - a.cardIds.length)[0]
        const id = keeper === undefined ? uid('g') : keeper.id
        updateBoard((current) => ({
          ...current,
          groups: [
            ...(current.groups || [])
              .filter((group) => group.id !== id)
              .map((group) => ({
                ...group,
                cardIds: group.cardIds.filter((cardId) => !chosenIds.includes(cardId)),
              }))
              .filter((group) => group.cardIds.length > 0),
            {
              id,
              title: keeper === undefined ? '' : keeper.title,
              color: keeper === undefined ? 'blue' : keeper.color,
              cardIds: chosenIds,
            },
          ],
        }))
        setSelectedGroupId(id)
        setGroupEditId(keeper !== undefined && keeper.title.trim() !== '' ? null : id)
        setSelectedIds([])
        setSelectedCardId(null)
        setSelectedEdgeId(null)
      }, [board, selectedCardId, selectedIds, updateBoard])

      const cardsInGroupTree = useCallback((group, groups, cards) => {
        const found = []
        const walk = (current) => {
          for (const cardId of current.cardIds || []) {
            const card = cards.find((item) => item.id === cardId)
            if (card !== undefined) found.push(card)
          }
          for (const child of groups.filter((item) => item.parentId === current.id)) walk(child)
        }
        walk(group)
        return found
      }, [])

      const startGroupDrag = useCallback((event, group) => {
        if (event.button !== 0 || board === null) return
        event.preventDefault()
        event.stopPropagation()
        const members = cardsInGroupTree(group, board.groups || [], board.cards)
        groupDragRef.current = {
          id: group.id,
          startX: event.clientX,
          startY: event.clientY,
          origins: members.map((card) => ({ id: card.id, x: card.x, y: card.y })),
          moved: false,
        }
        setSelectedGroupId(group.id)
        setSelectedCardId(null)
        setSelectedIds([])
        setSelectedEdgeId(null)
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch (_) {}
      }, [board, cardsInGroupTree])

      const moveGroupDrag = useCallback((event) => {
        const drag = groupDragRef.current
        if (drag === null) return
        const dx = (event.clientX - drag.startX) / view.zoom
        const dy = (event.clientY - drag.startY) / view.zoom
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true
        if (!drag.moved) return
        updateBoard((current) => ({
          ...current,
          cards: current.cards.map((card) => {
            const origin = drag.origins.find((item) => item.id === card.id)
            if (origin === undefined) return card
            return { ...card, x: Math.round(origin.x + dx), y: Math.round(origin.y + dy) }
          }),
        }))
      }, [updateBoard, view.zoom])

      const endGroupDrag = useCallback(() => {
        groupDragRef.current = null
      }, [])

      const startResize = useCallback((event, card, dirX, dirY) => {
        if (event.button !== 0 || editingCardId === card.id) return
        event.preventDefault()
        event.stopPropagation()
        const size = cardSize(card)
        resizeRef.current = {
          id: card.id,
          kind: card.kind,
          dirX,
          dirY,
          startX: event.clientX,
          startY: event.clientY,
          originX: card.x,
          originY: card.y,
          originW: size.w,
          originH: size.h,
        }
        setResizingId(card.id)
        setSelectedCardId(card.id)
        setSelectedEdgeId(null)
        setMenu(null)
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch (_) {}
      }, [editingCardId])

      const moveResize = useCallback((event) => {
        const resize = resizeRef.current
        if (resize === null) return
        event.stopPropagation()
        const dx = (event.clientX - resize.startX) / view.zoom
        const dy = (event.clientY - resize.startY) / view.zoom
        const limits = sizeLimits(resize.kind)
        const w = Math.min(limits.maxW, Math.max(limits.minW, resize.originW + resize.dirX * dx))
        const card = board === null ? undefined : board.cards.find((item) => item.id === resize.id)
        const fitted = card === undefined ? null : fittedNoteHeight({ ...card, w })
        const h = fitted === null
          ? Math.min(limits.maxH, Math.max(limits.minH, resize.originH + resize.dirY * dy))
          : fitted
        updateCard(resize.id, {
          w: Math.round(w),
          h: Math.round(h),
          x: Math.round(resize.dirX < 0 ? resize.originX + resize.originW - w : resize.originX),
          y: Math.round(resize.dirY < 0 ? resize.originY + resize.originH - h : resize.originY),
        })
      }, [board, updateCard, view.zoom])

      const endResize = useCallback(() => {
        if (resizeRef.current === null) return
        resizeRef.current = null
        setResizingId(null)
      }, [])

      const resetCardSize = useCallback((card) => {
        if (card === null || card === undefined) return
        const preset = card.kind === 'shape' ? SHAPE_SIZE[shapeOf(card)] : null
        const fallback = card.kind === 'board' ? { w: BOX_W, h: BOX_H } : preset || { w: NOTE_W, h: NOTE_H }
        updateCard(card.id, { w: fallback.w, h: fallback.h })
      }, [updateCard])

      const startPan = useCallback((event) => {
        if (event.button === 0) setTagMark('')
        if (event.button !== 0 && event.button !== 1) return
        const handPan = event.button === 1 || spaceHeldRef.current
        if (event.button === 1) event.preventDefault()
        if (handPan) {
          const point = screenToWorld(event.clientX, event.clientY)
          panRef.current = {
            startX: event.clientX,
            startY: event.clientY,
            originX: view.x,
            originY: view.y,
            worldX: point.x,
            worldY: point.y,
            moved: false,
            picking: false,
            spacePan: true,
          }
          setPanning(true)
          try { event.currentTarget.setPointerCapture(event.pointerId) } catch (_) {}
          return
        }
        if (presentOn && presentTool === 'eraser') {
          const point = screenToWorld(event.clientX, event.clientY)
          const hit = strokeAtPoint(presentStrokes, point, 22 / view.zoom)
          if (hit !== undefined) {
            setPresentStrokes((current) => current.filter((stroke) => stroke.id !== hit.id))
          }
          return
        }
        if (presentOn && (presentTool === 'marker' || presentTool === 'pen')) {
          const point = screenToWorld(event.clientX, event.clientY)
          const rounded = { x: Math.round(point.x), y: Math.round(point.y) }
          const stroke = { id: uid('p'), tool: presentTool, points: [rounded, rounded] }
          presentDrawRef.current = stroke
          setLivePresentStroke(stroke)
          try { event.currentTarget.setPointerCapture(event.pointerId) } catch (_) {}
          return
        }
        if (drawOn && shapeTool === '' && drawTool === 'eraser' && board !== null) {
          const point = screenToWorld(event.clientX, event.clientY)
          const hit = strokeAtPoint(board.strokes || [], point, 18 / view.zoom)
          if (hit !== undefined) {
            updateBoard((current) => ({ ...current, strokes: (current.strokes || []).filter((stroke) => stroke.id !== hit.id) }))
            setSelectedStrokeId((current) => (current === hit.id ? null : current))
          }
          return
        }
        if (drawOn && shapeTool === '' && drawTool === 'select') return
        if (drawOn && board !== null && (event.target === event.currentTarget || (event.target && typeof event.target.closest === 'function' && event.target.closest('.dsh-inkboard-world, .dsh-inkboard-strokes, .dsh-inkboard-empty') !== null))) {
          const point = screenToWorld(event.clientX, event.clientY)
          const rounded = { x: Math.round(point.x), y: Math.round(point.y) }
          const stroke = { id: uid('s'), tool: shapeTool || drawTool, points: [rounded, rounded] }
          drawRef.current = stroke
          setLiveStroke(stroke)
          try { event.currentTarget.setPointerCapture(event.pointerId) } catch (_) {}
          return
        }
        const point = screenToWorld(event.clientX, event.clientY)
        panRef.current = {
          startX: event.clientX,
          startY: event.clientY,
          originX: view.x,
          originY: view.y,
          worldX: point.x,
          worldY: point.y,
          moved: false,
          picking: !handPan,
          spacePan: handPan,
        }
        setPanning(true)
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch (_) {}
      }, [board, drawOn, drawTool, presentOn, presentStrokes, presentTool, screenToWorld, shapeTool, updateBoard, view.zoom])

      const movePan = useCallback((event) => {
        const presenting = presentDrawRef.current
        if (presenting !== null) {
          const point = screenToWorld(event.clientX, event.clientY)
          const next = { x: Math.round(point.x), y: Math.round(point.y) }
          const last = presenting.points[presenting.points.length - 1]
          if (Math.hypot(next.x - last.x, next.y - last.y) < 2 || presenting.points.length >= 800) return
          presenting.points.push(next)
          setLivePresentStroke({ id: presenting.id, tool: presenting.tool, points: presenting.points.slice() })
          return
        }
        const drawing = drawRef.current
        if (drawing !== null) {
          const point = screenToWorld(event.clientX, event.clientY)
          const next = { x: Math.round(point.x), y: Math.round(point.y) }
          if (drawing.tool === 'pen') {
            const last = drawing.points[drawing.points.length - 1]
            if (Math.hypot(next.x - last.x, next.y - last.y) < 2 || drawing.points.length >= 800) return
            drawing.points.push(next)
          } else {
            drawing.points = [drawing.points[0], next]
          }
          setLiveStroke({ id: drawing.id, tool: drawing.tool, points: drawing.points.slice() })
          return
        }
        const pan = panRef.current
        if (pan === null) return
        const dx = event.clientX - pan.startX
        const dy = event.clientY - pan.startY
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) pan.moved = true
        if (!pan.moved) return
        if (!pan.spacePan && (pan.picking || marqueeRef.current !== null)) {
          const point = screenToWorld(event.clientX, event.clientY)
          const next = { x: pan.worldX, y: pan.worldY, w: point.x - pan.worldX, h: point.y - pan.worldY }
          marqueeRef.current = next
          setMarquee(next)
          return
        }
        paintWorld(pan.originX + dx, pan.originY + dy, view.zoom)
      }, [paintWorld, screenToWorld, view.zoom])

      const endPan = useCallback((event) => {
        const presenting = presentDrawRef.current
        presentDrawRef.current = null
        setLivePresentStroke(null)
        if (presenting !== null && presenting.points.length >= 2) {
          const [start, end] = [presenting.points[0], presenting.points[presenting.points.length - 1]]
          const travelled = presenting.points.reduce((sum, point, index) => {
            if (index === 0) return 0
            const previous = presenting.points[index - 1]
            return sum + Math.hypot(point.x - previous.x, point.y - previous.y)
          }, 0)
          if (travelled >= 4 || Math.hypot(end.x - start.x, end.y - start.y) >= 4) {
            setPresentStrokes((current) => [...current, presenting].slice(-400))
          }
        }
        const drawing = drawRef.current
        drawRef.current = null
        setLiveStroke(null)
        if (drawing !== null && drawing.points.length >= 2) {
          const [start, end] = [drawing.points[0], drawing.points[drawing.points.length - 1]]
          const tooShort = drawing.tool !== 'pen' && Math.hypot(end.x - start.x, end.y - start.y) < 6
          if (tooShort) {
            /* 误点一下不落笔，避免留下删不掉的箭头头。 */
          } else if (SHAPES.includes(drawing.tool)) {
            const sized = clampSize('shape', Math.abs(end.x - start.x), Math.abs(end.y - start.y))
            const side = drawing.tool === 'square' ? Math.max(sized.w, sized.h) : 0
            createShapeAt(
              { x: Math.min(start.x, end.x) + (side || sized.w) / 2, y: Math.min(start.y, end.y) + (side || sized.h) / 2 },
              drawing.tool,
              side ? { w: side, h: side } : sized,
              false,
            )
            setDrawTool('select')
            setShapeTool('')
          } else {
            updateBoard((current) => ({ ...current, strokes: [...(current.strokes || []), drawing].slice(-400) }))
            setSelectedStrokeId(drawing.id)
            setDrawTool('select')
            setShapeTool('')
          }
        }
        const pan = panRef.current
        const picked = marqueeRef.current
        panRef.current = null
        marqueeRef.current = null
        setMarquee(null)
        setPanning(false)
        if (pan !== null && pan.moved && pan.spacePan && event && Number.isFinite(event.clientX)) {
          updateView({ x: pan.originX + event.clientX - pan.startX, y: pan.originY + event.clientY - pan.startY })
        }
        if (picked !== null && (Math.abs(picked.w) > 4 || Math.abs(picked.h) > 4)) {
          const ids = cardsInRect(picked)
          setSelectedIds(ids)
          setSelectedCardId(ids.length === 1 ? ids[0] : null)
          setDetailsOpen(false)
          setSelectedGroupId(null)
          setSelectedEdgeId(null)
          setSelectedStrokeId(null)
          setSelectedFigureId(null)
          return
        }
        if (pan !== null && !pan.moved) {
          setSelectedCardId(null)
          setDetailsOpen(false)
          setSelectedIds([])
          setSelectedGroupId(null)
          setSelectedEdgeId(null)
          setSelectedStrokeId(null)
        }
      }, [cardsInRect, createShapeAt, updateBoard, updateView])

      const onCanvasDoubleClick = useCallback((event) => {
        if (presentOn) return
        if (event.target && typeof event.target.closest === 'function'
          && (event.target.closest('[data-inkboard-card]') !== null
            || event.target.closest('[data-inkboard-edge]') !== null
            || event.target.closest('.dsh-inkboard-line-toolbar') !== null
            || event.target.closest('.dsh-inkboard-menu') !== null
            || event.target.closest('.dsh-inkboard-menu-backdrop') !== null)) return
        addCardAt(event.clientX, event.clientY)
      }, [addCardAt, presentOn])

      const zoomBy = useCallback((factor) => {
        const element = canvasRef.current
        if (element === null) return
        const rect = element.getBoundingClientRect()
        const nextZoom = clamp(view.zoom * factor, 0.35, 2.5)
        const pointerX = rect.width / 2
        const pointerY = rect.height / 2
        const worldX = (pointerX - view.x) / view.zoom
        const worldY = (pointerY - view.y) / view.zoom
        updateView({ zoom: nextZoom, x: pointerX - worldX * nextZoom, y: pointerY - worldY * nextZoom })
      }, [view.x, view.y, view.zoom, updateView])

      const resetView = useCallback(() => {
        updateView({ x: 18, y: 18, zoom: 1 })
      }, [updateView])

      const openMention = useCallback((targetId) => {
        if (doc === null) return
        const targetBoard = doc.boards.find((item) => item.cards.some((card) => card.id === targetId))
        if (targetBoard === undefined) return
        const target = targetBoard.cards.find((card) => card.id === targetId)
        if (target === undefined) return
        const element = canvasRef.current
        const rect = element === null ? { width: 900, height: 680 } : element.getBoundingClientRect()
        const size = cardSize(target)
        const zoom = clamp(targetBoard.view.zoom, 0.35, 2.5)
        const view = {
          x: Math.round(rect.width / 2 - (target.x + size.w / 2) * zoom),
          y: Math.round(rect.height / 2 - (target.y + size.h / 2) * zoom),
          zoom,
        }
        setDoc((previous) => previous === null ? previous : {
          ...previous,
          activeBoardId: targetBoard.id,
          boards: previous.boards.map((item) => (item.id === targetBoard.id ? { ...item, view } : item)),
        })
        setSelectedCardId(targetId)
        setSelectedEdgeId(null)
        setMenu(null)
        setEditingCardId(null)
        setMention(null)
        setSearchOpen(false)
      }, [doc])

      const searchHits = (() => {
        const needle = searchQuery.trim().toLowerCase()
        if (doc === null || needle === '') return []
        const hits = []
        for (const item of doc.boards) {
          for (const card of item.cards) {
            if (card.kind === 'shape') continue
            const title = card.title || ''
            const body = card.body || ''
            const flat = `${title}\n${body}`.replace(/\s+/g, ' ')
            const at = flat.toLowerCase().indexOf(needle)
            if (at === -1) continue
            const where = title.toLowerCase().includes(needle) ? 'title' : 'body'
            hits.push({
              card,
              board: item,
              where,
              snippet: flat.slice(Math.max(0, at - 18), at + 42),
            })
            if (hits.length >= 40) return hits
          }
        }
        return hits
      })()

      const gatherSearch = useCallback(() => {
        if (doc === null || searchPick.length === 0) return
        const picked = []
        for (const item of doc.boards) {
          for (const card of item.cards) {
            if (searchPick.includes(card.id) && card.kind !== 'board') picked.push(card)
          }
        }
        if (picked.length === 0) return
        const childId = uid('b')
        const title = searchQuery.trim().slice(0, 40) || t('search')
        const child = {
          id: childId,
          parentId: doc.rootId,
          title,
          cards: [],
          edges: [],
          view: { x: 24, y: 24, zoom: 1 },
          figures: [],
          strokes: [],
        }
        const refs = picked.slice(0, 40).map((card, index) => ({
          id: uid('c'),
          title: '',
          body: '@' + (card.title || card.body.split('\n')[0] || t('untitled')).slice(0, 80),
          color: 'white',
          x: 48 + (index % 3) * 250,
          y: 48 + Math.floor(index / 3) * 150,
          w: NOTE_W,
          h: NOTE_H,
          mentions: [card.id],
        }))
        const root = doc.boards.find((item) => item.id === doc.rootId) || doc.boards[0]
        const rightmost = root.cards.reduce((max, card) => Math.max(max, card.x + card.w), 40)
        const boxCard = {
          id: uid('c'),
          kind: 'board',
          boardId: childId,
          title,
          body: '',
          color: 'gray',
          x: Math.round(rightmost + 64),
          y: 60,
          w: BOX_W,
          h: BOX_H,
        }
        setDoc((previous) => {
          if (previous === null) return previous
          return {
            ...previous,
            activeBoardId: childId,
            boards: [...previous.boards.map((item) => item.id === previous.rootId
              ? { ...item, cards: [...item.cards, boxCard] }
              : item), { ...child, cards: refs }],
          }
        })
        setSearchOpen(false)
        setSearchPick([])
        setSelectedCardId(null)
      }, [doc, searchPick, searchQuery, t])

      if (doc === null || board === null) {
        return h('div', { ref: rootRef, className: 'dsh-inkboard-root' },
          h('div', { className: 'dsh-inkboard-loading' }, t('loading')))
      }

      const renderEdge = (edge) => {
        const from = board.cards.find((card) => card.id === edge.from)
        const to = board.cards.find((card) => card.id === edge.to)
        if (from === undefined || to === undefined) return null
        const style = edgeStyleOf(edge)
        const geometry = edgeGeometry(from, to, style)
        const active = selectedEdgeId === edge.id
        const strokeWidth = 1.4 + style.width * 0.7
        const arrowSize = 6 + style.width * 1.3
        return h('g', { key: edge.id },
          active
            ? h('path', {
              d: geometry.d,
              className: 'dsh-inkboard-edge-halo',
              style: { stroke: style.color, strokeWidth: strokeWidth + 7 },
            })
            : null,
          h('path', {
            d: geometry.d,
            className: 'dsh-inkboard-edge-line',
            style: {
              stroke: style.color,
              strokeWidth,
              strokeDasharray: style.dashed ? '7 5' : undefined,
            },
          }),
          style.arrow === 'end' || style.arrow === 'both'
            ? h('path', {
              d: arrowPath(geometry.end.x, geometry.end.y, geometry.endAngle, arrowSize),
              className: 'dsh-inkboard-edge-arrow',
              style: { fill: style.color },
            })
            : null,
          style.arrow === 'both'
            ? h('path', {
              d: arrowPath(geometry.start.x, geometry.start.y, geometry.startAngle, arrowSize),
              className: 'dsh-inkboard-edge-arrow',
              style: { fill: style.color },
            })
            : null,
          active
            ? h('g', { className: 'dsh-inkboard-edge-ends' },
              h('circle', {
                cx: geometry.start.x, cy: geometry.start.y, r: 3.6,
                style: { fill: 'none', stroke: style.color, strokeWidth: 1.6 },
              }),
              h('circle', {
                cx: geometry.end.x, cy: geometry.end.y, r: 3.6,
                style: { fill: 'none', stroke: style.color, strokeWidth: 1.6 },
              }))
            : null,
          edge.rel
            ? h('text', {
              x: geometry.mid.x,
              y: geometry.mid.y - 8,
              className: 'dsh-inkboard-edge-label',
              textAnchor: 'middle',
            }, t('rel' + edge.rel.charAt(0).toUpperCase() + edge.rel.slice(1)))
            : null,
          h('path', {
            d: geometry.d,
            className: 'dsh-inkboard-edge-hit',
            'data-inkboard-edge': edge.id,
            onPointerDown: (event) => {
              event.stopPropagation()
              setSelectedEdgeId(edge.id)
              setSelectedCardId(null)
              setMenu(null)
              focusCanvas()
            },
            onContextMenu: (event) => {
              event.preventDefault()
              event.stopPropagation()
              setSelectedEdgeId(edge.id)
              setSelectedCardId(null)
            },
          }))
      }

      const renderMentionedText = (card, text) => {
        const ids = Array.isArray(card.mentions) ? card.mentions : []
        if (ids.length === 0 || text === '') return text
        const targets = []
        for (const board of doc.boards) {
          for (const item of board.cards) {
            if (!ids.includes(item.id)) continue
            const title = (item.title || item.body.split('\n')[0] || '').trim()
            if (title !== '') targets.push({ id: item.id, title, isBox: item.kind === 'board' })
          }
        }
        if (targets.length === 0) return card.body
        targets.sort((a, b) => b.title.length - a.title.length)
        const pattern = new RegExp('@(' + targets.map((item) => item.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'g')
        const parts = []
        let cursor = 0
        let match = pattern.exec(text)
        let index = 0
        while (match !== null) {
          if (match.index > cursor) parts.push(text.slice(cursor, match.index))
          const target = targets.find((item) => item.title === match[1])
          parts.push(h('span', {
            key: 'm' + index + '-' + match.index,
            className: 'dsh-inkboard-mention-chip' + (target !== undefined && target.isBox ? ' is-box' : ''),
            role: 'link',
            tabIndex: 0,
            title: target === undefined ? match[0] : t('mentionOpen'),
            onClick: (event) => {
              event.stopPropagation()
              if (target !== undefined) openMention(target.id)
            },
            onKeyDown: (event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              event.stopPropagation()
              if (target !== undefined) openMention(target.id)
            },
            'data-mention-source': match[0],
            onPointerDown: (event) => event.stopPropagation(),
            onDoubleClick: (event) => event.stopPropagation(),
          }, target !== undefined && target.isBox ? h(IconBoard, { size: 10 }) : null,
            h('span', { className: 'dsh-inkboard-mention-chip-text' }, target === undefined ? match[0] : target.title)))
          index += 1
          cursor = match.index + match[0].length
          match = pattern.exec(text)
        }
        if (cursor < text.length) parts.push(text.slice(cursor))
        return parts
      }

      /* 选区在正文里的位置，要按源文字算。引用块在源里是 @标题，不能按显示出来的字数算。 */
      const sourceIndexIn = (root, targetNode) => {
        let index = 0
        const walk = (node) => {
          if (node === targetNode) return index
          if (node.nodeType === 3) {
            index += node.textContent.length
            return null
          }
          if (node.nodeType !== 1) return null
          const source = node.getAttribute && node.getAttribute('data-mention-source')
          if (source !== null && node !== root) {
            if (node.contains(targetNode)) return 'chip'
            index += source.length
            return null
          }
          for (const child of node.childNodes) {
            const found = walk(child)
            if (found !== null) return found
          }
          return null
        }
        return walk(root)
      }

      const wordSelectionIn = (root) => {
        const selection = window.getSelection()
        if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) return null
        const range = selection.getRangeAt(0)
        if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null
        const startBase = sourceIndexIn(root, range.startContainer)
        const endBase = sourceIndexIn(root, range.endContainer)
        if (startBase === 'chip' || endBase === 'chip' || startBase === null || endBase === null) return null
        const start = startBase + (range.startContainer.nodeType === 3 ? range.startOffset : 0)
        const end = endBase + (range.endContainer.nodeType === 3 ? range.endOffset : 0)
        const from = Math.min(start, end)
        const to = Math.max(start, end)
        const text = selection.toString()
        if (text.trim() === '' || text.includes('\n') || text.includes('@') || text.trim().length > 40) return null
        return { from, to, text }
      }

      const pointInSelection = (x, y) => {
        const selection = window.getSelection()
        if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) return false
        const rects = selection.getRangeAt(0).getClientRects()
        for (const rect of rects) {
          if (x >= rect.left - 3 && x <= rect.right + 3 && y >= rect.top - 3 && y <= rect.bottom + 3) return true
        }
        return false
      }

      const clearExtract = () => {
        const drag = extractRef.current
        extractRef.current = null
        setExtractGhost(null)
        if (drag === null) return
        window.removeEventListener('pointermove', drag.move)
        window.removeEventListener('pointerup', drag.end)
        window.removeEventListener('pointercancel', drag.end)
      }

      const endExtract = (event) => {
        const drag = extractRef.current
        clearExtract()
        if (drag === null || drag.moved !== true || board === null) return
        const card = board.cards.find((item) => item.id === drag.cardId)
        if (card === undefined) return
        const host = drag.keep === 'inspector'
          ? document.querySelector('.dsh-inkboard-inspector')
          : document.querySelector(`[data-inkboard-card="${CSS.escape(drag.cardId)}"]`)
        const inside = host !== null && event.clientX !== undefined && host.getBoundingClientRect
          && (() => {
            const rect = host.getBoundingClientRect()
            return event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom
          })()
        if (inside) return
        const source = drag.field === 'title' ? card.title : card.body
        const raw = source.slice(drag.from, drag.to)
        const label = raw.trim()
        if (label === '' || label.length > 200 || label.includes('\n') || label.includes('@')) return
        const lead = raw.indexOf(label)
        const at = drag.from + (lead < 0 ? 0 : lead)
        const next = source.slice(0, at) + '@' + label + source.slice(at + label.length)
        const point = screenToWorld(event.clientX, event.clientY)
        const neu = {
          id: uid('c'),
          title: label,
          body: '',
          color: 'white',
          x: Math.round(point.x - NOTE_W / 2),
          y: Math.round(point.y - 28),
          w: NOTE_W,
          h: NOTE_H,
          mentions: [card.id],
        }
        const edge = { id: uid('e'), from: card.id, to: neu.id, rel: 'mentions', ...EDGE_DEFAULT }
        updateBoard((current) => ({
          ...current,
          cards: [...current.cards.map((item) => {
            if (item.id !== card.id) return item
            const mentions = Array.from(new Set([...(item.mentions || []), neu.id])).slice(0, 100)
            return drag.field === 'title'
              ? { ...item, title: next, mentions }
              : { ...item, body: next, mentions }
          }), neu],
          edges: [...current.edges, edge],
        }))
        setSelectedIds([])
        setSelectedEdgeId(null)
        window.getSelection()?.removeAllRanges()
      }

      const startLineDrag = (event, card, from, to, rawLine, keep) => {
        if (event.button !== 0 || card.kind === 'board' || card.kind === 'shape') return
        const label = String(rawLine || '').trim()
        if (label === '' || label.length > 200 || label.includes('@')) return
        event.preventDefault()
        event.stopPropagation()
        const drag = {
          cardId: card.id,
          field: 'body',
          from,
          to,
          label,
          keep,
          x: event.clientX,
          y: event.clientY,
          moved: false,
          move: (moveEvent) => {
            const current = extractRef.current
            if (current === null) return
            if (Math.abs(moveEvent.clientX - current.x) > 6 || Math.abs(moveEvent.clientY - current.y) > 6) current.moved = true
            if (current.moved) setExtractGhost({ text: current.label, x: moveEvent.clientX, y: moveEvent.clientY })
          },
          end: (endEvent) => endExtract(endEvent),
        }
        extractRef.current = drag
        window.addEventListener('pointermove', drag.move)
        window.addEventListener('pointerup', drag.end)
        window.addEventListener('pointercancel', drag.end)
      }

      const renderLines = (card, text, keep) => {
        const lines = String(text || '').split('\n')
        let offset = 0
        return lines.map((line, index) => {
          const from = offset
          const to = offset + line.length
          offset = to + 1
          const label = line.trim()
          const cited = label.startsWith('@')
          const canDrag = label !== '' && !cited && label.length <= 200
          return h('div', {
            key: 'line-' + index + '-' + from,
            className: 'dsh-inkboard-line' + (cited ? ' is-cited' : ''),
          },
          canDrag
            ? h('button', {
              type: 'button',
              className: 'dsh-inkboard-line-grip',
              title: t('extractWord'),
              'aria-label': t('extractWord'),
              onPointerDown: (event) => startLineDrag(event, card, from, to, line, keep),
              onClick: (event) => event.stopPropagation(),
            }, h('span', { className: 'dsh-inkboard-line-dots', 'aria-hidden': 'true' }))
            : h('span', { className: 'dsh-inkboard-line-grip is-empty' }),
          h('div', { className: 'dsh-inkboard-line-text' }, line === '' ? '\u00a0' : renderMentionedText(card, line)))
        })
      }

      const startWordDrag = (event, card, field) => {
        if (event.button !== 0 || card.kind === 'board' || card.kind === 'shape') return
        if (selectedCardId !== card.id || editingCardId === card.id) return
        const picked = wordSelectionIn(event.currentTarget)
        if (picked === null || !pointInSelection(event.clientX, event.clientY)) {
          event.stopPropagation()
          return
        }
        event.preventDefault()
        event.stopPropagation()
        const drag = {
          cardId: card.id,
          field,
          from: picked.from,
          to: picked.to,
          label: picked.text.trim(),
          x: event.clientX,
          y: event.clientY,
          moved: false,
          move: (moveEvent) => {
            const current = extractRef.current
            if (current === null) return
            if (Math.abs(moveEvent.clientX - current.x) > 6 || Math.abs(moveEvent.clientY - current.y) > 6) current.moved = true
            if (current.moved) setExtractGhost({ text: current.label, x: moveEvent.clientX, y: moveEvent.clientY })
          },
          end: (endEvent) => endExtract(endEvent),
        }
        extractRef.current = drag
        window.addEventListener('pointermove', drag.move)
        window.addEventListener('pointerup', drag.end)
        window.addEventListener('pointercancel', drag.end)
      }

      const renderCard = (card) => {
        const editing = editingCardId === card.id
        const active = selectedCardId === card.id || selectedIds.includes(card.id)
        const source = linkFrom === card.id || (linkPreview !== null && linkPreview.fromId === card.id)
        const target = linkPreview !== null && linkPreview.targetId === card.id
        const degree = board.edges.filter((edge) => edge.from === card.id || edge.to === card.id).length
        const isBox = card.kind === 'board' && card.boardId !== ''
        const isShape = card.kind === 'shape'
        const childBoard = isBox ? doc.boards.find((item) => item.id === card.boardId) || null : null
        const childCardCount = childBoard === null ? 0 : childBoard.cards.filter((item) => item.kind !== 'board').length
        const childBoxCount = childBoard === null ? 0 : doc.boards.filter((item) => item.parentId === childBoard.id).length
        const boxTitle = childBoard === null ? (card.title || t('untitledBox')) : (childBoard.title || t('untitledBox'))
        const candidates = editing && mention !== null ? mentionCandidates(mention.query) : []
        const images = !isBox && !isShape && Array.isArray(card.images) ? card.images : []
        const pending = !isBox && !isShape ? (pendingImages[card.id] || []) : []
        return h('div', {
          key: card.id,
          className: 'dsh-inkboard-card'
            + (active ? ' is-active' : '')
            + (source ? ' is-source' : '')
            + (target ? ' is-link-target' : '')
            + (editing ? ' is-editing' : '')
            + (isBox ? ' is-box' : '')
            + (isShape ? ' is-shape is-shape-' + shapeOf(card) : '')
            + (draggingId === card.id ? ' is-dragging' : '')
            + (dropBoxId === card.id ? ' is-drop-target' : '')
            + (resizingId === card.id ? ' is-resizing' : '')
            + (mode === 'connect' ? ' is-connecting' : '')
            + (tagMark !== '' && !(card.tags || []).includes(tagMark) ? ' is-tag-dim' : ''),
          'data-inkboard-card': card.id,
          draggable: false,
          onDragStart: isShape ? undefined : (event) => {
            questionDragRef.current = card.id
            event.dataTransfer.setData('text/inkboard-card', card.id)
            event.dataTransfer.effectAllowed = 'move'
          },
          'data-color': isBox ? boxTone(card) : card.color,
          'data-uses': isBox || isShape ? undefined : String(Math.min(8, cardUses(card.id, doc))),
          title: dropBoxId === card.id ? t('dropIntoBox') : isBox ? t('boxClickHint') : isShape ? t('shapeHint') : undefined,
          style: {
            left: card.x,
            top: card.y,
            width: cardSize(card).w,
            height: fittedNoteHeight(card) || cardSize(card).h,
          },
          onPointerDown: (event) => startCardDrag(event, card),
          onPointerMove: moveCardDrag,
          onPointerUp: endCardDrag,
          onPointerCancel: endCardDrag,
          onDoubleClick: (event) => {
            event.stopPropagation()
            if (editing) return
            if (isBox && childBoard !== null) openBoard(childBoard.id)
            else startInlineEdit(card)
          },
          onContextMenu: (event) => {
            event.preventDefault()
            event.stopPropagation()
            if (editing || isShape) return
            selectCard(card.id)
            const element = canvasRef.current
            const rect = element === null ? { left: 0, top: 0, width: 800, height: 600 } : element.getBoundingClientRect()
            setMenu({
              left: clamp(event.clientX - rect.left, 6, Math.max(6, rect.width - 220)),
              top: clamp(event.clientY - rect.top, 6, Math.max(6, rect.height - 280)),
              world: screenToWorld(event.clientX, event.clientY),
              cardId: card.id,
            })
          },
          onDragOver: images.length >= 0 && !isBox && !isShape
            ? (event) => {
              if (![...event.dataTransfer.types].includes('Files')) return
              event.preventDefault()
              event.stopPropagation()
            }
            : undefined,
          onDrop: !isBox && !isShape
            ? (event) => {
              const files = [...event.dataTransfer.files].filter((file) => IMAGE_MIME.includes(file.type))
              if (files.length === 0) return
              event.preventDefault()
              event.stopPropagation()
              attachImages(card.id, files)
            }
            : undefined,
          onPaste: !isBox && !isShape ? (event) => pasteImages(event, card.id) : undefined,
        },
        h('div', { className: 'dsh-inkboard-card-content' + (images.length > 0 ? ' has-images' : '') },
          editing
            ? h('textarea', {
              ref: inlineEditorRef,
              className: 'dsh-inkboard-inline-editor',
              value: editingDraft,
              placeholder: isShape ? t('shapeLabel') : isBox ? t('boxNamePlaceholder') : t('newCardPlaceholder'),
              'aria-label': isShape ? t('shapeLabel') : isBox ? t('boxNamePlaceholder') : t('cardTitle'),
              onChange: (event) => changeInline(event.target.value),
              onBlur: finishInlineEdit,
              onPointerDown: (event) => event.stopPropagation(),
              onDoubleClick: (event) => event.stopPropagation(),
              onKeyDown: (event) => {
                if (mention !== null && candidates.length > 0) {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault(); event.stopPropagation()
                    setMentionActive((i) => (i + 1) % candidates.length)
                    return
                  }
                  if (event.key === 'ArrowUp') {
                    event.preventDefault(); event.stopPropagation()
                    setMentionActive((i) => (i - 1 + candidates.length) % candidates.length)
                    return
                  }
                  if (event.key === 'Enter' || event.key === 'Tab') {
                    event.preventDefault(); event.stopPropagation()
                    acceptMention(candidates[mentionActive] || candidates[0])
                    return
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault(); event.stopPropagation()
                    setMention(null)
                    return
                  }
                }
                if (event.key === 'Escape' || ((event.metaKey || event.ctrlKey) && event.key === 'Enter')) {
                  event.preventDefault()
                  event.stopPropagation()
                  finishInlineEdit()
                }
              },
            })
            : isShape
              ? [
                h('svg', {
                  key: 'glyph',
                  className: 'dsh-inkboard-shape-svg',
                  viewBox: '0 0 100 100',
                  preserveAspectRatio: 'none',
                  'aria-hidden': true,
                },
                shapeOf(card) === 'ellipse'
                  ? h('ellipse', { cx: 50, cy: 50, rx: 47, ry: 47 })
                  : shapeOf(card) === 'triangle'
                    ? h('polygon', { points: '50,6 96,94 4,94' })
                    : h('rect', { x: 3, y: 3, width: 94, height: 94, rx: shapeOf(card) === 'square' ? 6 : 8 })),
                editing
                  ? null
                  : h('div', {
                    key: 'label',
                    className: 'dsh-inkboard-shape-label' + (card.title === '' && card.body === '' ? ' is-empty' : ''),
                  }, card.title === '' && card.body === ''
                    ? null
                    : [card.title, card.body].filter((part) => part !== '').join('\n')),
              ]
              : isBox
              ? [
                h('div', { key: 'box-head', className: 'dsh-inkboard-box-head' },
                  isBox && Array.isArray(card.images) && card.images[0]
                    ? h('span', { className: 'dsh-inkboard-box-cover' }, h(CardImage, { id: card.images[0].id }))
                    : h(IconBook, { size: 22 }),
                  h('div', { className: 'dsh-inkboard-box-head-copy' },
                    titleEditId === card.id
                      ? h('input', {
                        className: 'dsh-inkboard-box-title-input',
                        value: titleDraft,
                        maxLength: 300,
                        autoFocus: true,
                        'aria-label': t('boxNamePlaceholder'),
                        onFocus: (event) => event.currentTarget.select(),
                        onPointerDown: (event) => event.stopPropagation(),
                        onClick: (event) => event.stopPropagation(),
                        onDoubleClick: (event) => event.stopPropagation(),
                        onChange: (event) => changeTitle(event.target.value),
                        onBlur: () => finishTitleEdit(false),
                        onKeyDown: (event) => {
                          if (event.key === 'Enter' && event.nativeEvent?.isComposing !== true) {
                            event.preventDefault()
                            event.stopPropagation()
                            finishTitleEdit(false)
                          } else if (event.key === 'Escape') {
                            event.preventDefault()
                            event.stopPropagation()
                            finishTitleEdit(true)
                          }
                        },
                      })
                      : h('div', {
                        className: 'dsh-inkboard-box-title',
                        role: 'button',
                        tabIndex: 0,
                        title: t('editBoxName'),
                        'aria-label': t('editBoxName'),
                        onPointerDown: (event) => event.stopPropagation(),
                        onClick: (event) => {
                          event.stopPropagation()
                          beginTitleEdit(card)
                        },
                        onDoubleClick: (event) => event.stopPropagation(),
                        onKeyDown: (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            event.stopPropagation()
                            beginTitleEdit(card)
                          }
                        },
                      }, boxTitle),
                    h('div', { className: 'dsh-inkboard-box-meta' },
                      `${childCardCount} ${t('cardsLabel')}`
                      + (childBoxCount > 0 ? ` · ${childBoxCount} ${t('boxesLabel')}` : ''),
                      degree > 0
                        ? h('span', { className: 'dsh-inkboard-box-degree' },
                          h(IconLink, { size: 10 }),
                          h('span', null, String(degree)))
                        : null))),
                h('div', {
                  key: 'box-chips',
                  className: 'dsh-inkboard-box-chips',
                  style: { gridTemplateColumns: `repeat(${boxChipColumns(card)}, minmax(0, 1fr))` },
                },
                  childBoard === null
                    ? h('div', { className: 'dsh-inkboard-box-empty' }, t('boxEmpty'))
                    : childBoard.cards.length === 0
                      ? h('div', { className: 'dsh-inkboard-box-empty' }, t('boxEmpty'))
                      : (() => {
                        const chipLimit = boxChipLimit(card)
                        const chips = childBoard.cards.slice(0, chipLimit).map((childCard) => {
                          const childIsBox = childCard.kind === 'board'
                          const childTarget = childIsBox
                            ? doc.boards.find((item) => item.id === childCard.boardId)
                            : null
                          const chipTitle = childIsBox
                            ? (childTarget === null || childTarget === undefined
                              ? (childCard.title || t('untitledBox'))
                              : (childTarget.title || t('untitledBox')))
                            : (childCard.title || childCard.body.split('\n')[0] || t('untitled'))
                          return h('span', {
                            key: childCard.id,
                            className: 'dsh-inkboard-box-chip',
                            'data-color': childCard.color,
                            title: chipTitle,
                          },
                          childIsBox ? h(IconBoard, { size: 12 }) : h(IconNote, { size: 12 }),
                          h('span', { className: 'dsh-inkboard-box-chip-text' }, chipTitle))
                        })
                        if (childBoard.cards.length > chipLimit) {
                          chips.push(h('span', {
                            key: 'more',
                            className: 'dsh-inkboard-box-chip is-more',
                          }, `+${childBoard.cards.length - chipLimit}`))
                        }
                        return chips
                      })()),
              ]
              : [
                !isBox && !isShape && card.source?.loc
                  ? h('div', { key: 'chapter', className: 'dsh-inkboard-card-chapter', title: card.source.loc }, card.source.loc)
                  : null,
                !isBox && !isShape && (card.type === '' || card.type === 'question')
                  ? h('button', {
                    key: 'mark',
                    type: 'button',
                    className: 'dsh-inkboard-question-mark' + (card.type === 'question' ? ' is-on' : ''),
                    title: card.type === 'question' ? t('unmarkQuestion') : t('markQuestion'),
                    'aria-label': card.type === 'question' ? t('unmarkQuestion') : t('markQuestion'),
                    'aria-pressed': card.type === 'question',
                    onPointerDown: (event) => event.stopPropagation(),
                    onDoubleClick: (event) => event.stopPropagation(),
                    onClick: (event) => {
                      event.stopPropagation()
                      if (card.type === 'question') {
                        updateCard(card.id, { type: '', questionLevel: '', questionKind: '', parentQuestionId: '' })
                        return
                      }
                      const text = questionText(card)
                      updateCard(card.id, {
                        type: 'question',
                        questionLevel: card.questionLevel || 'specific',
                        questionKind: questionKindOf(text),
                      })
                    },
                  }, '?')
                  : null,
                h('div', {
                  key: 'title',
                  className: 'dsh-inkboard-card-title' + (card.title === '' ? ' is-placeholder' : ''),
                  onPointerDown: (event) => {
                    if (isBox || isShape) return
                    event.stopPropagation()
                    startWordDrag(event, card, 'title')
                  },
                  onClick: isBox || isShape ? undefined : (event) => {
                    event.stopPropagation()
                    startInlineEdit(card, { field: 'title' })
                  },
                  onDoubleClick: isBox || isShape ? undefined : (event) => event.stopPropagation(),
                }, card.title === '' ? t('untitled') : renderMentionedText(card, card.title)),
                !isBox && !isShape && card.body === ''
                  ? (!active ? null : h('div', {
                    key: 'body-empty',
                    className: 'dsh-inkboard-card-body is-empty',
                    onPointerDown: (event) => event.stopPropagation(),
                    onClick: (event) => {
                      event.stopPropagation()
                      startInlineEdit(card, { field: 'body', line: 0 })
                    },
                    onDoubleClick: (event) => event.stopPropagation(),
                  }, t('cardBody')))
                  : h('div', {
                    key: 'body',
                    className: 'dsh-inkboard-card-body' + (!editing && !isBox && !isShape && card.body !== '' ? ' is-lines' : ''),
                    style: !editing && !isBox && !isShape ? undefined : { WebkitLineClamp: String(cardBodyLines(card)) },
                    onPointerDown: (event) => {
                      if (isBox || isShape) return
                      event.stopPropagation()
                      if (event.target.closest('.dsh-inkboard-line-grip') !== null) return
                      startWordDrag(event, card, 'body')
                    },
                    onClick: isBox || isShape ? undefined : (event) => {
                      event.stopPropagation()
                      const line = event.target.closest('.dsh-inkboard-line')
                      const index = line === null ? 0 : Math.max(0, Array.from(line.parentElement.children).indexOf(line))
                      startInlineEdit(card, { field: 'body', line: index })
                    },
                    onDoubleClick: isBox || isShape ? undefined : (event) => event.stopPropagation(),
                  }, !editing && !isBox && !isShape
                    ? renderLines(card, card.body, 'card')
                    : renderMentionedText(card, card.body)),
                images.length === 0 && pending.length === 0
                  ? null
                  : h('div', { key: 'images', className: 'dsh-inkboard-card-images' },
                    images.map((image) => h('div', {
                      key: image.id,
                      className: 'dsh-inkboard-card-image-frame',
                    }, h(CardImage, {
                      id: image.id,
                      ratio: image.w > 0 && image.h > 0 ? `${image.w} / ${image.h}` : undefined,
                    }))),
                    pending.map((image) => h('div', {
                      key: image.key,
                      className: 'dsh-inkboard-card-image-frame',
                    }, h('img', {
                      className: 'dsh-inkboard-card-image',
                      src: image.url,
                      alt: '',
                      draggable: false,
                      style: image.w > 0 && image.h > 0 ? { aspectRatio: `${image.w} / ${image.h}` } : undefined,
                    })))),
                isBox || isShape || !card.type
                  ? null
                  : h('div', { key: 'type', className: 'dsh-inkboard-card-type' },
                    t('type' + card.type.charAt(0).toUpperCase() + card.type.slice(1)),
                    card.type === 'question' && card.questionKind
                      ? h('span', null, ' · ' + t('kind' + card.questionKind.charAt(0).toUpperCase() + card.questionKind.slice(1)))
                      : null),
                degree > 0 || (Array.isArray(card.mentions) && card.mentions.length > 0)
                  ? h('div', { key: 'foot', className: 'dsh-inkboard-card-foot' },
                    degree > 0 ? h(IconLink, { size: 11 }) : null,
                    degree > 0 ? h('span', null, String(degree)) : null,
                    Array.isArray(card.mentions) && card.mentions.length > 0
                      ? h('span', { className: 'dsh-inkboard-card-mentions' }, '@' + card.mentions.length)
                      : null)
                  : null,
                isShape
                  ? null
                  : h('div', {
                    key: 'tags',
                    className: 'dsh-inkboard-card-tags',
                    onPointerDown: (event) => event.stopPropagation(),
                    onClick: (event) => event.stopPropagation(),
                    onDoubleClick: (event) => event.stopPropagation(),
                  },
                  (card.tags || []).map((id) => {
                    const tag = allTags().find((item) => item.id === id)
                    if (tag === undefined) return null
                    return h('button', {
                      key: id,
                      type: 'button',
                      className: 'dsh-inkboard-tag' + (tagFilter === id ? ' is-on' : ''),
                      onClick: (event) => {
                        event.stopPropagation()
                        setTagFilter((current) => (current === id ? '' : id))
                      },
                    }, '# ' + tag.name)
                  }),
                  active
                    ? h('button', {
                      type: 'button',
                      className: 'dsh-inkboard-tag is-add',
                      title: t('tagAdd'),
                      onClick: (event) => {
                        event.stopPropagation()
                        const rect = event.currentTarget.getBoundingClientRect()
                        setTagDraft('')
                        setTagPicker({ cardId: card.id, x: rect.left, y: rect.bottom + 6 })
                      },
                    }, '+ ' + t('tagAdd'))
                    : null),
              ]),
        editing && mention !== null
          ? h('div', {
            key: 'mention',
            className: 'dsh-inkboard-mention',
            onPointerDown: (event) => event.stopPropagation(),
            onDoubleClick: (event) => event.stopPropagation(),
          },
            h('div', { className: 'dsh-inkboard-mention-label' }, t('mentionLabel')),
            candidates.length === 0
              ? h('div', { className: 'dsh-inkboard-mention-empty' }, t('mentionEmpty'))
              : candidates.map((c, index) => h('button', {
                key: c.card.id,
                type: 'button',
                className: 'dsh-inkboard-mention-item' + (index === mentionActive ? ' is-active' : ''),
                onPointerDown: (event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  acceptMention(c)
                },
              }, c.card.kind === 'board' ? h(IconBoard, { size: 12 }) : h(IconNote, { size: 12 }),
                h('span', { className: 'dsh-inkboard-mention-copy' },
                  h('span', { className: 'dsh-inkboard-mention-title' }, c.card.title || c.card.body.split('\n')[0] || t('untitled')),
                  h('span', { className: 'dsh-inkboard-mention-path' }, c.path)),
                h('span', { className: 'dsh-inkboard-mention-kind' + (c.card.kind === 'board' ? ' is-box' : '') },
                  c.card.kind === 'board' ? t('boxType') : t('cardType')))))
          : null,
        editing || isShape
          ? null
          : h('button', {
            type: 'button',
            className: 'dsh-inkboard-card-details' + (selectedCardId === card.id && detailsOpen ? ' is-on' : ''),
            title: t('openDetails'),
            'aria-label': t('openDetails'),
            'aria-pressed': selectedCardId === card.id && detailsOpen,
            onPointerDown: (event) => event.stopPropagation(),
            onDoubleClick: (event) => event.stopPropagation(),
            onClick: (event) => {
              event.stopPropagation()
              if (selectedCardId === card.id && detailsOpen) {
                setDetailsOpen(false)
                return
              }
              selectCard(card.id, { details: true })
            },
          }, h(IconPanel, { size: 13 })),
        editing
          ? null
          : ['top', 'right', 'bottom', 'left'].map((side) => h('button', {
            key: 'link-' + side,
            type: 'button',
            className: 'dsh-inkboard-card-handle is-' + side,
            title: t('dragToConnect'),
            'aria-label': t('dragToConnect'),
            tabIndex: -1,
            onPointerDown: (event) => startLinkDrag(event, card, side),
            onPointerMove: moveLinkDrag,
            onPointerUp: (event) => { event.stopPropagation(); endLinkDrag(event) },
            onPointerCancel: cancelLinkDrag,
          }, h('span', { className: 'dsh-inkboard-handle-dot' }))),
        editing
          ? null
          : ['nw', 'ne', 'sw', 'se'].map((corner) => h('span', {
            key: 'resize-' + corner,
            className: 'dsh-inkboard-resize is-' + corner,
            role: 'presentation',
            title: t('resizeCard'),
            onPointerDown: (event) => startResize(event, card,
              corner === 'nw' || corner === 'sw' ? -1 : 1,
              corner === 'nw' || corner === 'ne' ? -1 : 1),
            onPointerMove: moveResize,
            onPointerUp: (event) => { event.stopPropagation(); endResize() },
            onPointerCancel: endResize,
            onDoubleClick: (event) => event.stopPropagation(),
          })))
      }

      const inspector = selectedCard !== null && detailsOpen
        ? (() => {
          const isBox = selectedCard.kind === 'board' && selectedCard.boardId !== ''
          const isShape = selectedCard.kind === 'shape'
          const childBoard = isBox ? doc.boards.find((item) => item.id === selectedCard.boardId) || null : null
          const boxTitle = childBoard === null ? selectedCard.title : childBoard.title
          const degree = board.edges.filter((edge) => edge.from === selectedCard.id || edge.to === selectedCard.id).length
          const childCardCount = childBoard === null ? 0 : childBoard.cards.filter((item) => item.kind !== 'board').length
          const childBoxCount = childBoard === null ? 0 : doc.boards.filter((item) => item.parentId === childBoard.id).length
          const size = cardSize(selectedCard)
          const defaultSize = isBox
            ? { w: BOX_W, h: BOX_H }
            : isShape ? SHAPE_SIZE[shapeOf(selectedCard)] : { w: NOTE_W, h: NOTE_H }
          const customSize = size.w !== defaultSize.w || size.h !== defaultSize.h
          const related = []
          const seenRelated = new Set()
          for (const item of doc.boards) {
            for (const card of item.cards) {
              const outgoing = Array.isArray(selectedCard.mentions) && selectedCard.mentions.includes(card.id)
              const incoming = Array.isArray(card.mentions) && card.mentions.includes(selectedCard.id)
              if ((!outgoing && !incoming) || card.id === selectedCard.id || seenRelated.has(card.id)) continue
              seenRelated.add(card.id)
              related.push({ card, board: item })
            }
          }
          return h('aside', { className: 'dsh-inkboard-inspector' + (inspectorWide ? ' is-wide' : '') },
            h('div', { className: 'dsh-inkboard-inspector-head' },
              h('div', { className: 'dsh-inkboard-inspector-heading' },
                h('span', { className: 'dsh-inkboard-inspector-type-icon' },
                  isBox ? h(IconBoard, { size: 14 }) : isShape ? h(ShapeGlyph, { size: 14, shape: shapeOf(selectedCard) }) : h(IconNote, { size: 14 })),
                h('span', { className: 'dsh-inkboard-kicker' }, isBox ? t('boxDetails') : isShape ? t('shapeDetails') : t('cardDetails')),
                h('span', {
                  className: 'dsh-inkboard-inspector-color-dot',
                  style: { background: isBox ? BOX_SWATCH[boxTone(selectedCard)] : SWATCH[selectedCard.color] },
                })),
              h('div', { className: 'dsh-inkboard-inspector-tools' },
                h('button', {
                  type: 'button',
                  className: 'dsh-inkboard-icon-btn' + (inspectorWide ? ' is-active' : ''),
                  title: inspectorWide ? t('dockDetails') : t('expandDetails'),
                  'aria-label': inspectorWide ? t('dockDetails') : t('expandDetails'),
                  'aria-pressed': inspectorWide,
                  onClick: () => setInspectorWide((value) => !value),
                }, h(IconPanel, { size: 15 })),
                h('button', {
                  type: 'button', className: 'dsh-inkboard-icon-btn is-danger',
                  title: isBox ? t('deleteBox') : isShape ? t('deleteShape') : t('deleteCard'),
                  'aria-label': isBox ? t('deleteBox') : isShape ? t('deleteShape') : t('deleteCard'),
                  onClick: () => removeCard(selectedCard.id, true),
                }, h(IconTrash, { size: 14 })),
                h('button', {
                  type: 'button', className: 'dsh-inkboard-icon-btn',
                  title: t('collapseDetails'), 'aria-label': t('collapseDetails'),
                  onClick: () => { setDetailsOpen(false); setInspectorWide(false) },
                }, h(IconChevronsRight, { size: 15 })))),
            h('input', {
              ref: titleRef,
              className: 'dsh-inkboard-input is-title is-inspector-title',
              value: isBox ? boxTitle : selectedCard.title,
              placeholder: isShape ? t('shapeLabel') : isBox ? t('boxNamePlaceholder') : t('cardTitle'),
              'aria-label': isShape ? t('shapeLabel') : isBox ? t('boxNamePlaceholder') : t('cardTitle'),
              onChange: (event) => {
                if (isBox) renameBoard(selectedCard.boardId, event.target.value)
                else updateCard(selectedCard.id, { title: event.target.value })
              },
              onPaste: isBox || isShape ? undefined : (event) => pasteImages(event, selectedCard.id),
            }),
            isBox || isShape
              ? null
              : h('div', { className: 'dsh-inkboard-inspector-body' },
                h('div', {
                  className: 'dsh-inkboard-body-read is-lines',
                  onPointerDown: (event) => {
                    if (event.target.closest('.dsh-inkboard-mention-chip') !== null) event.stopPropagation()
                    if (event.target.closest('.dsh-inkboard-line-grip') !== null) event.stopPropagation()
                  },
                  onClick: (event) => {
                    if (event.target.closest('.dsh-inkboard-line-grip, .dsh-inkboard-mention-chip') !== null) return
                    const area = event.currentTarget.parentElement?.querySelector('textarea')
                    if (area !== null && area !== undefined) area.focus()
                  },
                }, selectedCard.body === ''
                  ? h('span', { className: 'is-empty' }, t('cardBody'))
                  : renderLines(selectedCard, selectedCard.body, 'inspector')),
                h('textarea', {
                  className: 'dsh-inkboard-textarea is-inspector-body',
                  value: selectedCard.body,
                  placeholder: t('cardBody'),
                  'aria-label': t('cardBody'),
                  rows: 8,
                  onChange: (event) => updateCard(selectedCard.id, { body: event.target.value }),
                  onPaste: (event) => pasteImages(event, selectedCard.id),
                })),
            isShape
              ? null
              : h('div', { className: 'dsh-inkboard-field' },
                h('span', { className: 'dsh-inkboard-field-label' }, t('tags')),
                h('div', { className: 'dsh-inkboard-card-tags' },
                  (selectedCard.tags || []).map((id) => {
                    const tag = allTags().find((item) => item.id === id)
                    if (tag === undefined) return null
                    return h('button', {
                      key: id,
                      type: 'button',
                      className: 'dsh-inkboard-tag is-on',
                      title: t('tagDelete'),
                      onClick: () => toggleCardTag(selectedCard.id, id),
                    }, '# ' + tag.name + ' ×')
                  }),
                  h('button', {
                    type: 'button',
                    className: 'dsh-inkboard-tag is-add',
                    onClick: (event) => {
                      const rect = event.currentTarget.getBoundingClientRect()
                      setTagDraft('')
                      setTagPicker({ cardId: selectedCard.id, x: rect.left, y: rect.bottom + 6 })
                    },
                  }, '+ ' + t('tagAdd')))),
            isBox || isShape
              ? null
              : h('label', { className: 'dsh-inkboard-field' },
                h('span', { className: 'dsh-inkboard-field-label' }, t('cardTypeLabel')),
                h('select', {
                  className: 'dsh-inkboard-select',
                  value: selectedCard.type || '',
                  onChange: (event) => {
                    const type = event.target.value
                    updateCard(selectedCard.id, {
                      type,
                      questionLevel: type === 'question' ? (selectedCard.questionLevel || '') : '',
                      questionKind: type === 'question' ? (selectedCard.questionKind || '') : '',
                      parentQuestionId: type === 'question' ? (selectedCard.parentQuestionId || '') : '',
                      modelLevel: type === 'model' ? (selectedCard.modelLevel || '') : '',
                      facet: type === 'persuasion' ? (selectedCard.facet || '') : '',
                    })
                  },
                }, ['', 'question', 'thinking', 'model', 'person', 'concept', 'persuasion'].map((type) => h('option', {
                  key: type || 'note',
                  value: type,
                }, t(type === '' ? 'typeNote' : 'type' + type.charAt(0).toUpperCase() + type.slice(1)))))),
            selectedCard.type === 'question'
              ? h('label', { className: 'dsh-inkboard-field' },
                h('span', { className: 'dsh-inkboard-field-label' }, t('questionLevel')),
                h('select', {
                  className: 'dsh-inkboard-select',
                  value: selectedCard.questionLevel || '',
                  onChange: (event) => updateCard(selectedCard.id, { questionLevel: event.target.value }),
                }, [['', 'typeNote'], ['basic', 'levelBasic'], ['specific', 'levelSpecific']].map(([value, key]) => h('option', { key, value }, t(key)))))
              : null,
            selectedCard.type === 'question'
              ? h('label', { className: 'dsh-inkboard-field' },
                h('span', { className: 'dsh-inkboard-field-label' }, t('questionKind')),
                h('select', {
                  className: 'dsh-inkboard-select',
                  value: selectedCard.questionKind || '',
                  onChange: (event) => updateCard(selectedCard.id, { questionKind: event.target.value }),
                }, [['', 'typeNote'], ['what', 'kindWhat'], ['why', 'kindWhy'], ['how', 'kindHow'], ['whether', 'kindWhether']].map(([value, key]) => h('option', { key, value }, t(key)))))
              : null,
            selectedCard.type === 'question'
              ? h('label', { className: 'dsh-inkboard-field' },
                h('span', { className: 'dsh-inkboard-field-label' }, t('parentQuestion')),
                h('select', {
                  className: 'dsh-inkboard-select',
                  value: selectedCard.parentQuestionId || '',
                  onChange: (event) => updateCard(selectedCard.id, { parentQuestionId: event.target.value }),
                }, [h('option', { key: 'none', value: '' }, '—'),
                  ...findReusableCards(doc, '', 'question')
                    .filter((item) => item.card.id !== selectedCard.id)
                    .map((item) => h('option', { key: item.card.id, value: item.card.id }, item.card.title || t('untitled')))]))
              : null,
            selectedCard.type === 'model'
              ? h('label', { className: 'dsh-inkboard-field' },
                h('span', { className: 'dsh-inkboard-field-label' }, t('modelLevel')),
                h('select', {
                  className: 'dsh-inkboard-select',
                  value: selectedCard.modelLevel || '',
                  onChange: (event) => updateCard(selectedCard.id, { modelLevel: event.target.value }),
                }, [['', 'typeNote'], ['experience', 'levelExperience'], ['method', 'levelMethod'], ['principle', 'levelPrinciple'], ['philosophy', 'levelPhilosophy']].map(([value, key]) => h('option', { key, value }, t(key)))))
              : null,
            selectedCard.type === 'persuasion'
              ? h('label', { className: 'dsh-inkboard-field' },
                h('span', { className: 'dsh-inkboard-field-label' }, t('facet')),
                h('select', {
                  className: 'dsh-inkboard-select',
                  value: selectedCard.facet || '',
                  onChange: (event) => updateCard(selectedCard.id, { facet: event.target.value }),
                }, [['', 'typeNote'], ['feel', 'facetFeel'], ['reason', 'facetReason']].map(([value, key]) => h('option', { key, value }, t(key)))))
              : null,
            isBox || isShape
              ? null
              : h('div', { className: 'dsh-inkboard-field-row' },
                h('input', {
                  className: 'dsh-inkboard-input',
                  value: selectedCard.source?.title || '',
                  placeholder: t('sourceTitle'),
                  'aria-label': t('sourceTitle'),
                  onChange: (event) => updateCard(selectedCard.id, { source: { ...(selectedCard.source || {}), title: event.target.value.slice(0, 200) } }),
                }),
                sourceLink(selectedCard.source?.title) === ''
                  ? null
                  : h('button', {
                    type: 'button',
                    className: 'dsh-inkboard-btn',
                    title: sourceLink(selectedCard.source?.title),
                    onClick: () => {
                      const href = sourceLink(selectedCard.source?.title)
                      if (href !== '') window.open(href, '_blank', 'noopener,noreferrer')
                    },
                  }, t('sourceOpen')),
                h('input', {
                  className: 'dsh-inkboard-input',
                  value: selectedCard.source?.loc || '',
                  placeholder: t('sourceLoc'),
                  'aria-label': t('sourceLoc'),
                  onChange: (event) => updateCard(selectedCard.id, { source: { ...(selectedCard.source || {}), loc: event.target.value.slice(0, 120) } }),
                })),
            isBox || isShape
              ? null
              : h('div', { className: 'dsh-inkboard-image-row' },
                h('button', {
                  type: 'button',
                  className: 'dsh-inkboard-btn',
                  title: t('pasteImageHint'),
                  onClick: () => {
                    void takeClipboardImage(selectedCard.id, null, true).then((pasted) => {
                      if (pasted !== true) imageInputRef.current?.click()
                    })
                  },
                }, t('pasteImage')),
                h('input', {
                  ref: imageInputRef,
                  className: 'dsh-inkboard-image-input',
                  type: 'file',
                  accept: IMAGE_MIME.join(','),
                  multiple: true,
                  tabIndex: -1,
                  onChange: (event) => {
                    const files = [...event.target.files]
                    event.target.value = ''
                    if (files.length > 0) attachImages(selectedCard.id, files)
                  },
                }),
                (Array.isArray(selectedCard.images) ? selectedCard.images : []).length === 0
                  ? null
                  : h('div', { className: 'dsh-inkboard-image-thumbs' },
                    selectedCard.images.map((image) => h('div', {
                      key: image.id,
                      className: 'dsh-inkboard-image-thumb',
                    },
                    h(CardImage, { id: image.id, thumb: true }),
                    h('button', {
                      type: 'button',
                      className: 'dsh-inkboard-image-remove',
                      title: t('removeImage'),
                      'aria-label': t('removeImage'),
                      onClick: () => {
                        forgetImages([image.id])
                        updateCard(selectedCard.id, {
                          images: selectedCard.images.filter((item) => item.id !== image.id),
                        })
                      },
                    }, '×'))))),
            h('div', { className: 'dsh-inkboard-colors' },
              h('span', { className: 'dsh-inkboard-field-label' }, isBox ? t('boxColor') : t('color')),
              (isBox ? BOX_COLORS : COLORS).map((color) => {
                const active = (isBox ? boxTone(selectedCard) : selectedCard.color) === color
                return h('button', {
                  key: color,
                  type: 'button',
                  className: 'dsh-inkboard-swatch' + (active ? ' is-active' : ''),
                  style: { background: isBox ? BOX_SWATCH[color] : SWATCH[color] },
                  title: color,
                  'aria-label': `${isBox ? t('boxColor') : t('color')} ${color}`,
                  onClick: () => updateCard(selectedCard.id, { color }),
                })
              })),
            related.length > 0
              ? h('div', { className: 'dsh-inkboard-refs' },
                h('div', { className: 'dsh-inkboard-refs-title' }, t('backlinks')),
                related.map(({ card, board: item }) => h('button', {
                  key: card.id,
                  type: 'button',
                  className: 'dsh-inkboard-ref',
                  onPointerDown: (event) => event.stopPropagation(),
                  onClick: () => openMention(card.id),
                },
                h(card.kind === 'board' ? IconBoard : IconNote, { size: 12 }),
                h('span', { className: 'dsh-inkboard-ref-copy' },
                  h('span', { className: 'dsh-inkboard-ref-title' }, card.title || card.body.split('\n')[0] || t('untitled')),
                  h('span', { className: 'dsh-inkboard-ref-path' }, boardPathOf(item.id))))))
              : null,
            h('div', { className: 'dsh-inkboard-inspector-meta' },
              isBox ? h(IconBoard, { size: 12 }) : h(IconLink, { size: 12 }),
              h('span', null, isBox
                ? `${childCardCount} ${t('cardsLabel')}${childBoxCount > 0 ? ` · ${childBoxCount} ${t('boxesLabel')}` : ''}`
                : `${degree} ${t('connections')}`),
              h('span', { className: 'dsh-inkboard-inspector-size' }, `${Math.round(size.w)} × ${Math.round(size.h)}`),
              customSize
                ? h('button', {
                  type: 'button',
                  className: 'dsh-inkboard-inspector-size-reset',
                  onClick: () => resetCardSize(selectedCard),
                }, t('resetCardSize'))
                : null),
            h('div', { className: 'dsh-inkboard-inspector-note' },
              h(IconResize, { size: 12 }),
              h('span', null, t('resizeHint'))),
            isBox
              ? h('div', { className: 'dsh-inkboard-inspector-actions' },
                h('button', {
                  type: 'button', className: 'dsh-inkboard-btn',
                  disabled: childBoard === null,
                  onClick: () => { if (childBoard !== null) openBoard(childBoard.id) },
                }, h(IconArrow, { size: 14 }), t('openBox')),
                h('button', {
                  type: 'button', className: 'dsh-inkboard-btn is-danger',
                  onClick: () => removeCard(selectedCard.id, true),
                }, h(IconTrash, { size: 14 }), t('deleteBox')))
              : isShape
              ? h('div', { className: 'dsh-inkboard-inspector-actions' },
                h('button', {
                  type: 'button', className: 'dsh-inkboard-btn',
                  onClick: () => startInlineEdit(selectedCard),
                }, h(ShapeGlyph, { size: 14, shape: shapeOf(selectedCard) }), t('shapeLabel')),
                h('button', {
                  type: 'button', className: 'dsh-inkboard-btn is-danger',
                  onClick: () => removeCard(selectedCard.id, true),
                }, h(IconTrash, { size: 14 }), t('deleteShape')))
              : h('div', { className: 'dsh-inkboard-inspector-actions' },
                h('button', {
                  type: 'button', className: 'dsh-inkboard-btn',
                  onClick: () => startInlineEdit(selectedCard),
                }, h(IconNote, { size: 14 }), t('editCard')),
                h('button', {
                  type: 'button', className: 'dsh-inkboard-btn',
                  onClick: () => {
                    setMode('connect')
                    setLinkFrom(selectedCard.id)
                    setSelectedEdgeId(null)
                    setConnectHint(t('connectPickEnd'))
                  },
                }, h(IconLink, { size: 14 }), t('startConnect')),
                h('button', {
                  type: 'button', className: 'dsh-inkboard-btn is-danger',
                  onClick: () => removeCard(selectedCard.id, true),
                }, h(IconTrash, { size: 14 }), t('deleteCard'))))
        })()
        : null

      const selectedGroup = board === null || selectedGroupId === null
        ? null
        : (board.groups || []).find((group) => group.id === selectedGroupId) || null
      const groupInspector = selectedGroup === null
        ? null
        : h('aside', { className: 'dsh-inkboard-inspector', onPointerDown: (event) => event.stopPropagation() },
          h('div', { className: 'dsh-inkboard-inspector-head' }, t('group')),
          h('label', { className: 'dsh-inkboard-field' },
            h('span', { className: 'dsh-inkboard-field-label' }, t('groupTitle')),
            h('input', {
              className: 'dsh-inkboard-input',
              value: selectedGroup.title,
              placeholder: t('groupNamePlaceholder'),
              'aria-label': t('groupTitle'),
              autoFocus: groupEditId === selectedGroup.id,
              onChange: (event) => {
                const title = event.target.value.slice(0, 80)
                updateBoard((current) => ({
                  ...current,
                  groups: (current.groups || []).map((group) => (group.id === selectedGroup.id ? { ...group, title } : group)),
                }))
              },
            })),
          h('div', { className: 'dsh-inkboard-colors' },
            h('span', { className: 'dsh-inkboard-field-label' }, t('groupColor')),
            COLORS.filter((color) => color !== 'white').map((color) => h('button', {
              key: color,
              type: 'button',
              className: 'dsh-inkboard-swatch' + (selectedGroup.color === color ? ' is-active' : ''),
              style: { background: SWATCH[color] },
              title: color,
              'aria-label': `${t('groupColor')} ${color}`,
              onClick: () => updateBoard((current) => ({
                ...current,
                groups: (current.groups || []).map((group) => (group.id === selectedGroup.id ? { ...group, color } : group)),
              })),
            }))),
          h('div', { className: 'dsh-inkboard-inspector-note' },
            h('span', null, t('groupHint'))),
          h('div', { className: 'dsh-inkboard-inspector-actions' },
            h('button', {
              type: 'button',
              className: 'dsh-inkboard-btn',
              onClick: () => {
                updateBoard((current) => ({
                  ...current,
                  groups: (current.groups || [])
                    .filter((group) => group.id !== selectedGroup.id)
                    .map((group) => (group.parentId === selectedGroup.id ? { ...group, parentId: '' } : group)),
                }))
                setSelectedGroupId(null)
              },
            }, t('ungroup'))))

      let lineToolbar = null
      if (selectedEdge !== null) {
        const from = board.cards.find((card) => card.id === selectedEdge.from)
        const to = board.cards.find((card) => card.id === selectedEdge.to)
        if (from !== undefined && to !== undefined) {
          const style = edgeStyleOf(selectedEdge)
          const geometry = edgeGeometry(from, to, style)
          const element = canvasRef.current
          const canvasWidth = element === null ? 600 : element.clientWidth
          const canvasHeight = element === null ? 400 : element.clientHeight
          const midX = view.x + geometry.mid.x * view.zoom
          const midY = view.y + geometry.mid.y * view.zoom
          const left = clamp(midX, 150, Math.max(150, canvasWidth - 150))
          const top = clamp(midY, 68, Math.max(68, canvasHeight - 12))
          lineToolbar = h('div', {
            className: 'dsh-inkboard-line-toolbar',
            style: { left, top },
            onPointerDown: (event) => event.stopPropagation(),
            onContextMenu: (event) => {
              event.preventDefault()
              event.stopPropagation()
            },
          },
          EDGE_COLORS.map((color) => h('button', {
            key: color.value,
            type: 'button',
            className: 'dsh-inkboard-line-color' + (style.color === color.value ? ' is-active' : ''),
            style: { background: color.value },
            title: `${t('lineColor')} · ${color.name}`,
            'aria-label': `${t('lineColor')} ${color.name}`,
            onClick: () => updateEdge(selectedEdge.id, { color: color.value }),
          })),
          h('span', { className: 'dsh-inkboard-line-sep' }),
          [1, 2, 3].map((width) => h('button', {
            key: width,
            type: 'button',
            className: 'dsh-inkboard-line-tool' + (style.width === width ? ' is-active' : ''),
            title: `${t('lineWidth')} ${width}`,
            'aria-label': `${t('lineWidth')} ${width}`,
            onClick: () => updateEdge(selectedEdge.id, { width }),
          }, h('span', {
            className: 'dsh-inkboard-line-width-sample',
            style: { height: `${1 + width * 0.8}px` },
          }))),
          h('span', { className: 'dsh-inkboard-line-sep' }),
          h('button', {
            type: 'button',
            className: 'dsh-inkboard-line-tool' + (style.arrow !== 'none' ? ' is-active' : ''),
            title: `${t('lineArrow')} · ${style.arrow}`,
            'aria-label': t('lineArrow'),
            onClick: () => updateEdge(selectedEdge.id, {
              arrow: style.arrow === 'end' ? 'both' : style.arrow === 'both' ? 'none' : 'end',
            }),
          }, h(IconArrow, { size: 14 })),
          h('button', {
            type: 'button',
            className: 'dsh-inkboard-line-tool' + (style.curve === 'curved' ? ' is-active' : ''),
            title: t('lineCurve'),
            'aria-label': t('lineCurve'),
            onClick: () => updateEdge(selectedEdge.id, { curve: style.curve === 'curved' ? 'straight' : 'curved' }),
          }, style.curve === 'curved' ? h(IconCurve, { size: 14 }) : h(IconStraight, { size: 14 })),
          h('button', {
            type: 'button',
            className: 'dsh-inkboard-line-tool' + (style.dashed ? ' is-active' : ''),
            title: t('lineDashed'),
            'aria-label': t('lineDashed'),
            onClick: () => updateEdge(selectedEdge.id, { dashed: !style.dashed }),
          }, h(IconDashed, { size: 14 })),
          h('select', {
            className: 'dsh-inkboard-select',
            'aria-label': t('relLabel'),
            value: selectedEdge.rel || '',
            onChange: (event) => updateEdge(selectedEdge.id, { rel: event.target.value }),
          }, [['', 'relNone'], ['belongs', 'relBelongs'], ['similar', 'relSimilar'], ['answers', 'relAnswers'], ['placed', 'relPlaced'], ['proposes', 'relProposes'], ['supports', 'relSupports'], ['mentions', 'relMentions']]
            .map(([value, key]) => h('option', { key, value }, t(key)))),
          h('span', { className: 'dsh-inkboard-line-sep' }),
          h('button', {
            type: 'button',
            className: 'dsh-inkboard-line-tool is-danger',
            title: t('deleteEdge'),
            'aria-label': t('deleteEdge'),
            onClick: () => removeEdge(selectedEdge.id),
          }, h(IconTrash, { size: 14 })))
        }
      }

      const menuCard = menu !== null && menu.cardId
        ? board.cards.find((card) => card.id === menu.cardId) || null
        : null
      const moveTargets = menuCard === null
        ? []
        : doc.boards
          .filter((item) => item.id !== board.id)
          .filter((item) => {
            if (menuCard.kind === 'board' && menuCard.boardId !== '') {
              if (item.id === menuCard.boardId) return false
              if (boardSubtreeIds(doc.boards, menuCard.boardId).has(item.id)) return false
            }
            return true
          })
          .map((item) => ({ id: item.id, title: item.title || t('untitledBox') }))
          .filter((item) => item.title !== '')
      const menuView = menu === null
        ? null
        : h('div', {
          className: 'dsh-inkboard-menu-backdrop',
          onPointerDown: (event) => {
            event.stopPropagation()
            setMenu(null)
          },
          onDoubleClick: (event) => event.stopPropagation(),
        },
        h('div', {
          className: 'dsh-inkboard-menu' + (menuCard !== null ? ' is-move' : ''),
          style: { left: menu.left, top: menu.top },
          onPointerDown: (event) => event.stopPropagation(),
          onContextMenu: (event) => {
            event.preventDefault()
            event.stopPropagation()
          },
        },
        menuCard !== null
          ? [
            board.parentId
              ? h('button', {
                key: 'out',
                type: 'button',
                className: 'dsh-inkboard-menu-item',
                onClick: () => moveCardsInto([menuCard.id], board.parentId),
              }, h(IconBoard, { size: 16 }), h('span', null, t('moveOut')))
              : null,
            h('div', { key: 'move-label', className: 'dsh-inkboard-menu-label' }, t('moveToBox')),
            moveTargets.length === 0
              ? h('div', { key: 'move-empty', className: 'dsh-inkboard-menu-empty' }, t('mentionEmpty'))
              : h('div', { key: 'move-list', className: 'dsh-inkboard-menu-list' },
                moveTargets.map((item) => h('button', {
                  key: item.id,
                  type: 'button',
                  className: 'dsh-inkboard-menu-item',
                  onClick: () => moveCardsInto([menuCard.id], item.id),
                }, h(IconBoard, { size: 16 }), h('span', null, item.title)))),
          ]
          : isRoot
            ? [
              h('button', {
                key: 'board',
                type: 'button',
                className: 'dsh-inkboard-menu-item',
                onClick: () => addNestedBoxAt(menu.world),
              }, h(IconBoard, { size: 16 }), h('span', null, t('newCardBox'))),
            ]
            : [
              h('button', {
                key: 'note',
                type: 'button',
                className: 'dsh-inkboard-menu-item',
                onClick: () => createCardAt(menu.world),
              }, h(IconNote, { size: 16 }), h('span', null, t('noteCard'))),
              h('div', { key: 'sep-box', className: 'dsh-inkboard-menu-sep' }),
              h('button', {
                key: 'box',
                type: 'button',
                className: 'dsh-inkboard-menu-item',
                onClick: () => addNestedBoxAt(menu.world),
              }, h(IconBoard, { size: 16 }), h('span', null, t('newCardBox'))),
            ]))

      const assistantStatus = assistantError !== ''
        ? assistantError
        : recording
          ? `${t('assistantListening')} ${recordingSeconds}s`
          : transcribing
            ? t('assistantTranscribing')
            : assistantBusy
              ? t('assistantThinking')
              : assistantReply !== ''
                ? assistantReply
                : t('assistantEmpty')

      const speechControls = speechLoading && speechCatalog === null
        ? h('div', { className: 'dsh-inkboard-assistant-speech' }, t('assistantSpeechPreparing'))
        : speechError !== ''
          ? h('div', { className: 'dsh-inkboard-assistant-setup' },
            h('div', { className: 'dsh-inkboard-assistant-error' }, speechError),
            speechProvider === null
              ? null
              : h('button', {
                type: 'button',
                className: 'dsh-inkboard-btn',
                disabled: speechPreparing,
                onClick: () => { void prepareSpeech() },
              }, speechPreparing ? t('assistantSpeechPreparing') : t('assistantSpeechSetup')))
          : speechProvider === null
            ? h('div', { className: 'dsh-inkboard-assistant-speech is-muted' }, t('assistantSpeechUnavailable'))
            : speechReady
              ? h('div', { className: 'dsh-inkboard-assistant-speech is-ready' },
                h('span', { className: 'dsh-inkboard-assistant-dot' }),
                h('span', null, t('assistantSpeechReady')))
              : speechPhase === 'downloading'
                ? h('div', { className: 'dsh-inkboard-assistant-download' },
                  h('div', { className: 'dsh-inkboard-assistant-download-head' },
                    h('span', null, t('assistantSpeechDownloading')),
                    speechPercent === null ? null : h('span', null, `${speechPercent}%`)),
                  h('div', { className: 'dsh-inkboard-assistant-bar' },
                    h('span', { style: { width: `${speechPercent ?? 8}%` } })))
                : ['checking', 'loading', 'waking', 'cancelling'].includes(speechPhase)
                  ? h('div', { className: 'dsh-inkboard-assistant-speech' }, t('assistantSpeechPreparing'))
                  : h('div', { className: 'dsh-inkboard-assistant-setup' },
                    h('div', { className: 'dsh-inkboard-assistant-setup-hint' }, t('assistantSetupHint')),
                    speechPhase === 'failed' && speechProvider?.preparation?.message
                      ? h('div', { className: 'dsh-inkboard-assistant-error' }, speechProvider.preparation.message)
                      : null,
                    h('button', {
                      type: 'button',
                      className: 'dsh-inkboard-btn is-primary',
                      disabled: speechPreparing,
                      onClick: () => { void prepareSpeech() },
                    }, speechPreparing ? t('assistantSpeechPreparing') : t('assistantSpeechSetup')))

      const assistantView = h('div', {
        className: 'dsh-inkboard-assistant' + (assistantOpen ? ' is-open' : ''),
        onPointerDown: (event) => event.stopPropagation(),
        onDoubleClick: (event) => event.stopPropagation(),
        onWheel: (event) => event.stopPropagation(),
        onContextMenu: (event) => {
          event.preventDefault()
          event.stopPropagation()
        },
      },
      assistantOpen
        ? h('div', { className: 'dsh-inkboard-assistant-panel' },
          h('div', { className: 'dsh-inkboard-assistant-head' },
            h('span', { className: 'dsh-inkboard-assistant-icon' }, h(IconMic, { size: 16 })),
            h('div', { className: 'dsh-inkboard-assistant-head-copy' },
              h('div', { className: 'dsh-inkboard-assistant-title' }, t('assistantTitle')),
              h('div', { className: 'dsh-inkboard-assistant-sub' }, t('assistantModelHint'))),
            h('button', {
              type: 'button', className: 'dsh-inkboard-icon-btn',
              title: t('close'), 'aria-label': t('close'),
              onClick: closeAssistant,
            }, h(IconClose, { size: 14 }))),
          h('div', {
            className: 'dsh-inkboard-assistant-status'
              + (assistantError !== '' ? ' is-error' : '')
              + (assistantBusy || transcribing ? ' is-busy' : ''),
            role: 'status',
            'aria-live': 'polite',
          }, assistantStatus),
          speechControls,
          recording
            ? h('div', { className: 'dsh-inkboard-assistant-recording' },
              h('span', { className: 'dsh-inkboard-assistant-rec-dot' }),
              h('span', null, `${t('assistantRecording')} ${recordingSeconds}s`),
              h('span', { className: 'dsh-inkboard-assistant-rec-hint' }, `· ${t('assistantStop')}`))
            : transcribing
              ? h('div', { className: 'dsh-inkboard-assistant-recording is-busy' }, t('assistantTranscribing'))
              : null,
          h('div', { className: 'dsh-inkboard-assistant-input-row' },
            h('input', {
              className: 'dsh-inkboard-assistant-input',
              value: assistantText,
              maxLength: 600,
              placeholder: t('assistantPlaceholder'),
              'aria-label': t('assistantPlaceholder'),
              disabled: assistantBusy || transcribing || recording,
              onChange: (event) => setAssistantText(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter' && !event.shiftKey
                  && event.nativeEvent?.isComposing !== true) {
                  event.preventDefault()
                  void runAssistant()
                }
              },
            }),
            h('button', {
              type: 'button',
              className: 'dsh-inkboard-assistant-mic' + (recording ? ' is-recording' : ''),
              title: recording ? t('assistantStop') : t('assistant'),
              'aria-label': recording ? t('assistantStop') : t('assistant'),
              disabled: !speechReady || assistantBusy || transcribing,
              onClick: () => { void toggleRecording() },
            }, recording ? h(IconStop, { size: 16 }) : h(IconMic, { size: 16 })),
            h('button', {
              type: 'button',
              className: 'dsh-inkboard-assistant-send',
              title: t('assistantSend'),
              'aria-label': t('assistantSend'),
              disabled: assistantBusy || transcribing || recording || assistantText.trim() === '',
              onClick: () => { void runAssistant() },
            }, h(IconArrow, { size: 16 }))),
          h('div', { className: 'dsh-inkboard-assistant-hints' }, t('assistantExamples')),
          h('div', { className: 'dsh-inkboard-assistant-foot' },
            assistantUndo === null
              ? h('span', { className: 'dsh-inkboard-assistant-foot-hint' }, t('assistantModelHint'))
              : h('button', {
                type: 'button',
                className: 'dsh-inkboard-assistant-undo',
                onClick: undoAssistant,
              }, h(IconUndo, { size: 13 }), h('span', null, t('assistantUndo')))))
        : h('button', {
          type: 'button',
          className: 'dsh-inkboard-assistant-toggle',
          title: t('assistant'),
          'aria-label': t('assistant'),
          onClick: toggleAssistant,
        }, h(IconMic, { size: 15 }), h('span', null, t('assistant'))))

      const saveLabel = saveState === 'saved' ? t('saveSaved') : saveState === 'saving' ? t('saveSaving') : t('saveLocal')

      const ancestorTrail = []
      {
        const seen = new Set()
        let cursor = board
        while (cursor !== null && !seen.has(cursor.id)) {
          seen.add(cursor.id)
          ancestorTrail.unshift(cursor)
          cursor = cursor.parentId === null
            ? null
            : doc.boards.find((item) => item.id === cursor.parentId) || null
        }
      }
      const ancestors = ancestorTrail.slice(0, -1)
      const parentBoard = ancestors.length === 0 ? null : ancestors[ancestors.length - 1]
      const titleWrap = h('div', { className: 'dsh-inkboard-title-wrap' },
        h('span', { className: 'dsh-inkboard-title-icon' }, h(IconBook, { size: 15 })),
        ancestors.length === 0
          ? null
          : h('span', { className: 'dsh-inkboard-title-ancestors' },
            ancestors.map((item, index) => h('span', {
              key: item.id,
              className: 'dsh-inkboard-crumb-item',
            },
            index === 0
              ? null
              : h('span', { className: 'dsh-inkboard-crumb-sep' }, '/'),
            h('button', {
              type: 'button',
              className: 'dsh-inkboard-crumb',
              'data-depth': String(Math.min(index, 2)),
              title: item.title,
              onClick: () => openBoard(item.id),
            }, h('span', { className: 'dsh-inkboard-crumb-text' }, item.title))))),
        ancestors.length === 0
          ? null
          : h('span', { className: 'dsh-inkboard-crumb-sep dsh-inkboard-title-crumb-sep' }, '/'),
        h('input', {
          className: 'dsh-inkboard-title-input',
          value: board.title,
          placeholder: isRoot ? t('galleryTitle') : t('boardName'),
          'aria-label': t('boardName'),
          onChange: (event) => renameBoard(board.id, event.target.value),
        }))

      const viewSwitch = h('div', { className: 'dsh-inkboard-view-switch', role: 'tablist' },
        h('button', {
          type: 'button',
          role: 'tab',
          className: 'dsh-inkboard-view-tab' + (ontologyOpen ? '' : ' is-active'),
          'aria-selected': !ontologyOpen,
          onClick: () => setOntologyOpen(false),
        }, t('viewBoard')),
        h('button', {
          type: 'button',
          role: 'tab',
          className: 'dsh-inkboard-view-tab' + (ontologyOpen ? ' is-active' : ''),
          'aria-selected': ontologyOpen,
          title: t('ontologyHint'),
          onClick: () => setOntologyOpen(true),
        }, t('viewOntology')))
      const topbar = h('div', { className: 'dsh-inkboard-top' },
        viewSwitch,
        isRoot
          ? null
          : h('button', {
            type: 'button', className: 'dsh-inkboard-btn is-icon',
            title: `${t('back')} · ${parentBoard === null ? '' : parentBoard.title}`,
            'aria-label': t('back'),
            onClick: goBack,
          }, h(IconBack, { size: 15 })),
        titleWrap,
        isRoot || board.parentId === doc.rootId
          ? null
          : h('button', {
            type: 'button', className: 'dsh-inkboard-btn is-icon',
            title: t('allBoxes'), 'aria-label': t('allBoxes'),
            onClick: goRoot,
          }, h(IconBoard, { size: 15 })),
        isRoot
          ? null
          : h('button', {
            type: 'button', className: 'dsh-inkboard-btn is-icon is-danger-ghost', title: t('deleteBoard'), 'aria-label': t('deleteBoard'),
            onClick: deleteBoard,
          }, h(IconTrash, { size: 14 })),
        typeof props.onEnterWork !== 'function'
          ? null
          : h('button', {
            type: 'button',
            className: 'dsh-inkboard-btn',
            title: t('workModeHint'),
            'aria-label': t('workMode'),
            onClick: () => {
              if (workInDesktopShell()) {
                showWorkNote(t('workDesktop'))
                return
              }
              const pending = openWorkPicture()
              void (async () => {
                const picture = await pending
                if (picture === null) {
                  showWorkNote(t('workBlocked'))
                  return
                }
                if (workBus.external && workBus.picture === picture) return
                await flushSave()
                props.onEnterWork(picture)
              })()
            },
          }, t('workMode')))

      const presentButton = h('button', {
        key: 'present',
        type: 'button',
        className: 'dsh-inkboard-btn is-present' + (presentOn ? ' is-active' : ''),
        title: t('presentHint'),
        'aria-label': t('present'),
        'aria-pressed': presentOn,
        onClick: togglePresent,
      }, h(DrawGlyph, { size: 14, tool: 'marker' }), h('span', { className: 'dsh-inkboard-present-label' }, t('present')))
      const toolButtons = isRoot
        ? [
          h('button', {
            key: 'new-box',
            type: 'button', className: 'dsh-inkboard-btn is-primary',
            title: t('newCardBox'), 'aria-label': t('newCardBox'),
            onClick: addNestedBox,
          }, h(IconPlus, { size: 15 }), h('span', { className: 'dsh-inkboard-btn-label' }, t('newCardBox'))),
          presentButton,
          h('span', { key: 'sep', className: 'dsh-inkboard-toolbar-sep' }),
          h('button', {
            key: 'import',
            type: 'button', className: 'dsh-inkboard-btn',
            title: t('importHeptabase'), 'aria-label': t('importHeptabase'),
            onClick: openImport,
          }, h(IconImport, { size: 14 }), h('span', { className: 'dsh-inkboard-btn-label' }, t('importHeptabase'))),
        ]
        : [
          h('button', {
            key: 'note',
            type: 'button', className: 'dsh-inkboard-btn is-primary',
            onClick: () => { setCreateOpen(false); addCardAt() },
          }, h(IconPlus, { size: 15 }), h('span', { className: 'dsh-inkboard-btn-label' }, t('newCard'))),
          h('div', { key: 'create', className: 'dsh-inkboard-more is-create' },
            h('button', {
              type: 'button',
              className: 'dsh-inkboard-btn is-icon' + (createOpen ? ' is-active' : ''),
              title: t('newMore'),
              'aria-label': t('newMore'),
              'aria-expanded': createOpen,
              onClick: () => { setMoreOpen(false); setCreateOpen((value) => !value) },
            }, h(IconMore, { size: 14 })),
            createOpen
              ? h('div', { className: 'dsh-inkboard-more-menu is-down', onPointerDown: (event) => event.stopPropagation() },
                h('button', {
                  type: 'button',
                  className: 'dsh-inkboard-menu-item',
                  onClick: () => { setCreateOpen(false); addNestedBox() },
                }, h(IconBoard, { size: 14 }), h('span', null, t('newWhiteboard'))),
                h('button', {
                  type: 'button',
                  className: 'dsh-inkboard-menu-item',
                  onClick: () => { setCreateOpen(false); addNestedBoxAt({ x: 0, y: 0 }, doc.rootId) },
                }, h(IconPlus, { size: 14 }), h('span', null, t('newOuterBox'))))
              : null),
          h('button', {
            key: 'draw',
            type: 'button',
            className: 'dsh-inkboard-btn' + (drawOn ? ' is-active' : ''),
            title: t('drawHint'),
            'aria-label': t('draw'),
            'aria-pressed': drawOn,
            onClick: () => { setTidyOn(false); exitPresent(); setDrawOn((value) => !value) },
          }, h(DrawGlyph, { size: 14, tool: 'pen' })),
          presentButton,
          h('button', {
            key: 'decompose',
            type: 'button',
            className: 'dsh-inkboard-btn',
            title: modelReady === false ? t('decomposeNeedModel') : t('decomposeHint'),
            disabled: modelReady === false,
            onClick: () => { setDecomposeOpen(true); setDecomposeDraft(null) },
          }, h('span', { className: 'dsh-inkboard-btn-label' }, t('decompose'))),
          h('span', { key: 'arrange-sep', className: 'dsh-inkboard-toolbar-sep' }),
          h('button', {
            key: 'connect',
            type: 'button',
            className: 'dsh-inkboard-btn' + (mode === 'connect' ? ' is-active' : ''),
            title: mode === 'connect' ? t('connectHint') : t('connect'),
            onClick: toggleConnect,
          }, h(IconLink, { size: 14 }), h('span', { className: 'dsh-inkboard-btn-label' }, mode === 'connect' ? t('connectActive') : t('connect'))),
        ]

      const toolbar = h('div', { className: 'dsh-inkboard-toolbar' },
        ...toolButtons,
        selectedIds.length > 1
          ? h('button', {
            key: 'group',
            type: 'button',
            className: 'dsh-inkboard-btn',
            title: t('groupHint'),
            'aria-label': t('group'),
            onClick: createGroup,
          }, h('span', { className: 'dsh-inkboard-btn-label' }, t('group')))
          : null,
        h('button', {
          key: 'tidy',
          type: 'button',
          className: 'dsh-inkboard-btn' + (tidyOn ? ' is-active' : ''),
          title: t('tidyHint'),
          'aria-label': t('tidy'),
          'aria-pressed': tidyOn,
          onClick: () => { setDrawOn(false); exitPresent(); setTidyOn((value) => !value) },
        }, h('span', { className: 'dsh-inkboard-btn-label' }, t('tidy'))),
        h('span', { className: 'dsh-inkboard-spacer' }),
        h('button', {
          key: 'handoff',
          type: 'button',
          className: 'dsh-inkboard-btn is-handoff',
          title: t('handoffCodexHint'),
          'aria-label': t('handoffCodex'),
          onClick: () => { void copyAgentPrompt() },
        }, h('span', { className: 'dsh-inkboard-btn-label' }, copiedHint === 'handoff' ? t('sourcesCopied') : t('handoffCodex'))),
        h('button', {
          key: 'library',
          type: 'button',
          className: 'dsh-inkboard-btn' + (libraryOpen ? ' is-active' : ''),
          title: t('libraryHint'),
          'aria-label': t('library'),
          'aria-pressed': libraryOpen,
          onClick: () => { setMoreOpen(false); setLibraryQuery(''); setLibraryTab('card'); setLibraryOpen(true) },
        }, h(IconNote, { size: 14 }), h('span', { className: 'dsh-inkboard-btn-label' }, t('library'))),
        h('button', {
          key: 'tags',
          type: 'button',
          className: 'dsh-inkboard-btn' + (tagsOpen || tagFilter !== '' ? ' is-active' : ''),
          title: t('tagHint'),
          'aria-label': t('tags'),
          'aria-pressed': tagsOpen,
          onClick: () => { setMoreOpen(false); setTagsOpen(true) },
        }, h(IconTag, { size: 14 }), h('span', { className: 'dsh-inkboard-btn-label' }, t('tags'))),
        h('button', {
          key: 'search',
          type: 'button',
          className: 'dsh-inkboard-btn' + (searchOpen ? ' is-active' : ''),
          title: t('searchHint'),
          'aria-label': t('search'),
          'aria-pressed': searchOpen,
          onClick: () => { setMoreOpen(false); setSearchOpen(true) },
        }, h(IconSearch, { size: 14 }), h('span', { className: 'dsh-inkboard-btn-label' }, t('search'))),
        h('button', {
          type: 'button',
          className: 'dsh-inkboard-btn' + (sourcesOpen ? ' is-active' : ''),
          title: t('sourcesHint'),
          'aria-label': t('sources'),
          onClick: () => { setMoreOpen(false); void openSources() },
        }, h(IconPlug, { size: 14 }), h('span', { className: 'dsh-inkboard-btn-label' }, t('sources'))),
        h('div', { className: 'dsh-inkboard-more' },
          h('button', {
            type: 'button',
            className: 'dsh-inkboard-btn is-icon' + (moreOpen ? ' is-active' : ''),
            title: t('more'),
            'aria-label': t('more'),
            'aria-expanded': moreOpen,
            onClick: () => { setCreateOpen(false); setMoreOpen((value) => !value) },
          }, h(IconMore, { size: 16 })),
          moreOpen
            ? h('div', { className: 'dsh-inkboard-more-menu is-down', onPointerDown: (event) => event.stopPropagation() },
              h('button', {
                type: 'button',
                className: 'dsh-inkboard-menu-item',
                onClick: (event) => {
                  setMoreOpen(false)
                  const rect = event.currentTarget.getBoundingClientRect()
                  setExportAnchor({ left: Math.max(8, rect.left), top: rect.bottom + 6 })
                  setExportError(false)
                  setExportOpen(true)
                },
              }, h(IconDownload, { size: 14 }), h('span', null, t('exportBoard'))),
              h('button', {
                type: 'button',
                className: 'dsh-inkboard-menu-item',
                onClick: () => {
                  setMoreOpen(false)
                  setChangelogTab('done')
                  setChangelogOpen(true)
                },
              }, h(IconHistory, { size: 14 }), h('span', null, t('changelog'))))
            : null))

      const cardById = new Map(board.cards.map((card) => [card.id, card]))
      const slotFrames = (figure) => {
        const keys = FIGURE_SLOTS[figure.template] || []
        if (figure.template === 'matrix-2') {
          return keys.map((key, index) => ({ key, x: (index % 2) * 50, y: Math.floor(index / 2) * 50, w: 50, h: 50 }))
        }
        if (figure.template === 'triangle') {
          return [
            { key: 'a', x: 25, y: 0, w: 50, h: 46 },
            { key: 'b', x: 0, y: 52, w: 48, h: 48 },
            { key: 'c', x: 52, y: 52, w: 48, h: 48 },
          ]
        }
        if (figure.template === 'mindmap') {
          return [
            { key: 'root', x: 2, y: 36, w: 26, h: 28 },
            ...keys.filter((key) => key !== 'root').map((key, index) => ({
              key, x: 48, y: 4 + index * 24, w: 50, h: 20,
            })),
          ]
        }
        return keys.map((key, index) => {
          const span = 46 + index * (54 / Math.max(1, keys.length - 1))
          return { key, x: (100 - span) / 2, y: 8 + index * (84 / keys.length), w: span, h: 70 / keys.length }
        })
      }
      const mindmapLines = (figure) => {
        const frames = slotFrames(figure).filter((frame) => frame.key !== 'root')
        const root = slotFrames(figure).find((frame) => frame.key === 'root')
        if (root === undefined) return null
        const x0 = root.x + root.w
        const y0 = root.y + root.h / 2
        const fork = x0 + 8
        return h('svg', {
          className: 'dsh-inkboard-mindmap-lines',
          viewBox: '0 0 100 100',
          preserveAspectRatio: 'none',
          'aria-hidden': true,
        },
        h('path', { d: `M ${x0} ${y0} H ${fork}` }),
        frames.map((frame) => {
          const y = frame.y + frame.h / 2
          return h('path', { key: frame.key, d: `M ${fork} ${y0} C ${fork + 4} ${y0}, ${fork + 4} ${y}, ${frame.x} ${y}` })
        }))
      }
      const figureLayer = (board.figures || []).map((figure) => h('div', {
        key: figure.id,
        className: 'dsh-inkboard-figure'
          + (figure.template === 'mindmap' ? ' is-mindmap' : '')
          + (selectedFigureId === figure.id ? ' is-active' : ''),
        style: { left: figure.x, top: figure.y, width: figure.w, height: figure.h },
        onPointerDown: (event) => {
          if (event.target.closest('[data-inkboard-slot]')) return
          event.stopPropagation()
          setSelectedFigureId(figure.id)
          setSelectedCardId(null)
          figureDragRef.current = { id: figure.id, startX: event.clientX, startY: event.clientY, originX: figure.x, originY: figure.y }
          try { event.currentTarget.setPointerCapture(event.pointerId) } catch (_) {}
        },
        onPointerMove: (event) => {
          const drag = figureDragRef.current
          if (drag === null || drag.id !== figure.id) return
          updateBoard((current) => ({
            ...current,
            figures: (current.figures || []).map((item) => item.id === figure.id ? {
              ...item,
              x: Math.round(drag.originX + (event.clientX - drag.startX) / view.zoom),
              y: Math.round(drag.originY + (event.clientY - drag.startY) / view.zoom),
            } : item),
          }))
        },
        onPointerUp: () => { figureDragRef.current = null },
      },
      h('button', {
        type: 'button',
        className: 'dsh-inkboard-resize is-se',
        'aria-label': t('resize'),
        onPointerDown: (event) => {
          event.preventDefault()
          event.stopPropagation()
          figureResizeRef.current = {
            id: figure.id,
            startX: event.clientX,
            startY: event.clientY,
            originW: figure.w,
            originH: figure.h,
          }
          try { event.currentTarget.setPointerCapture(event.pointerId) } catch (_) {}
        },
        onPointerMove: (event) => {
          const resize = figureResizeRef.current
          if (resize === null || resize.id !== figure.id) return
          updateBoard((current) => ({
            ...current,
            figures: (current.figures || []).map((item) => item.id === figure.id ? {
              ...item,
              w: Math.max(220, Math.round(resize.originW + (event.clientX - resize.startX) / view.zoom)),
              h: Math.max(160, Math.round(resize.originH + (event.clientY - resize.startY) / view.zoom)),
            } : item),
          }))
        },
        onPointerUp: () => { figureResizeRef.current = null },
      }),
      figure.template === 'mindmap' ? mindmapLines(figure) : null,
      h('div', { className: 'dsh-inkboard-figure-title' }, figure.title || t('model' + figure.template.replace(/(^|-)([a-z])/g, (_, gap, letter) => letter.toUpperCase()).replace('-', ''))),
      slotFrames(figure).map((frame) => {
        const slot = figure.slots[frame.key] || { label: '', cardId: '' }
        const placed = slot.cardId ? cardById.get(slot.cardId) : undefined
        return h('div', {
          key: frame.key,
          className: 'dsh-inkboard-slot',
          'data-inkboard-slot': frame.key,
          'data-figure': figure.id,
          'data-slot': frame.key,
          style: { left: frame.x + '%', top: frame.y + '%', width: frame.w + '%', height: frame.h + '%' },
          onDoubleClick: (event) => {
            event.stopPropagation()
            if (placed && placed.kind === 'board' && placed.boardId) openBoard(placed.boardId)
          },
        },
        h('span', { className: 'dsh-inkboard-slot-label' }, slot.label),
        placed
          ? h('button', {
            type: 'button',
            className: 'dsh-inkboard-slot-card',
            'data-color': placed.color,
            onPointerDown: (event) => event.stopPropagation(),
            onClick: () => selectCard(placed.id),
          }, placed.title || t('untitled'),
          figure.template === 'mindmap'
            ? h('span', {
              className: 'dsh-inkboard-slot-clear',
              role: 'button',
              'aria-label': t('deleteEdge'),
              onPointerDown: (event) => event.stopPropagation(),
              onClick: (event) => {
                event.stopPropagation()
                updateBoard((current) => ({
                  ...current,
                  figures: (current.figures || []).map((item) => item.id === figure.id ? {
                    ...item,
                    slots: { ...item.slots, [frame.key]: { ...item.slots[frame.key], cardId: '' } },
                  } : item),
                }))
              },
            }, '×')
            : null)
          : h('span', { className: 'dsh-inkboard-slot-empty' }, ''))
      })))
      const startStrokeEdit = (event, stroke, mode) => {
        if (event.button !== 0) return
        event.stopPropagation()
        event.preventDefault()
        const point = screenToWorld(event.clientX, event.clientY)
        setStrokeEdit({
          id: stroke.id,
          mode,
          startX: point.x,
          startY: point.y,
          points: stroke.points.map((item) => ({ x: item.x, y: item.y })),
        })
        setSelectedStrokeId(stroke.id)
        setSelectedCardId(null)
        setSelectedIds([])
        setSelectedEdgeId(null)
        setSelectedFigureId(null)
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch (_) {}
      }
      const moveStrokeEdit = (event) => {
        const edit = strokeEdit
        if (edit === null) return
        const point = screenToWorld(event.clientX, event.clientY)
        const dx = Math.round(point.x - edit.startX)
        const dy = Math.round(point.y - edit.startY)
        updateBoard((current) => ({
          ...current,
          strokes: (current.strokes || []).map((stroke) => {
            if (stroke.id !== edit.id) return stroke
            if (edit.mode === 'move') {
              return { ...stroke, points: edit.points.map((item) => ({ x: item.x + dx, y: item.y + dy })) }
            }
            const next = edit.points.map((item) => ({ x: item.x, y: item.y }))
            const index = edit.mode === 'start' ? 0 : next.length - 1
            next[index] = { x: edit.points[index].x + dx, y: edit.points[index].y + dy }
            return { ...stroke, points: next }
          }),
        }))
      }
      const endStrokeEdit = () => setStrokeEdit(null)
      const strokePath = (stroke) => {
        const [start, end] = [stroke.points[0], stroke.points[stroke.points.length - 1]]
        if (stroke.tool === 'line' || stroke.tool === 'arrow') return `M ${start.x} ${start.y} L ${end.x} ${end.y}`
        if (stroke.tool === 'rect' || stroke.tool === 'square' || stroke.tool === 'triangle') {
          const x = Math.min(start.x, end.x)
          const y = Math.min(start.y, end.y)
          const width = stroke.tool === 'square' ? Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y)) : Math.abs(end.x - start.x)
          const height = stroke.tool === 'square' ? width : Math.abs(end.y - start.y)
          if (stroke.tool === 'triangle') return `M ${x + width / 2} ${y} L ${x + width} ${y + height} L ${x} ${y + height} Z`
          return `M ${x} ${y} h ${width} v ${height} h ${-width} Z`
        }
        if (stroke.tool === 'ellipse') {
          const rx = Math.abs(end.x - start.x) / 2
          const ry = Math.abs(end.y - start.y) / 2
          const cx = (start.x + end.x) / 2
          const cy = (start.y + end.y) / 2
          return `M ${cx - rx} ${cy} a ${rx} ${ry} 0 1 0 ${rx * 2} 0 a ${rx} ${ry} 0 1 0 ${-rx * 2} 0`
        }
        return stroke.points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')
      }
      const strokeLayer = h('svg', { className: 'dsh-inkboard-strokes', width: 1, height: 1 },
        h('defs', null, [...(board.strokes || []), ...(liveStroke === null ? [] : [liveStroke])]
          .filter((stroke) => stroke.tool === 'arrow')
          .map((stroke) => h('marker', {
            key: 'arrow-' + stroke.id,
            id: 'inkboard-arrow-' + stroke.id,
            viewBox: '0 0 10 10', refX: 8, refY: 5,
            markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse',
          }, h('path', { d: 'M 0 1.2 L 8 5 L 0 8.8 Z', className: 'dsh-inkboard-stroke-arrow' })))),
        [...(board.strokes || []), ...(liveStroke === null ? [] : [liveStroke])].map((stroke) => {
          const editable = selectedStrokeId === stroke.id && (stroke.tool === 'line' || stroke.tool === 'arrow')
          const start = stroke.points[0]
          const end = stroke.points[stroke.points.length - 1]
          return h('g', { key: stroke.id },
            selectedStrokeId === stroke.id
              ? h('path', { d: strokePath(stroke), className: 'dsh-inkboard-stroke-halo' })
              : null,
            h('path', {
              d: strokePath(stroke),
              className: 'dsh-inkboard-stroke' + (stroke.tool === 'arrow' ? ' is-arrow' : '') + (SHAPES.includes(stroke.tool) ? ' is-shape' : ''),
              style: stroke.tool === 'arrow' ? { markerEnd: `url(#inkboard-arrow-${stroke.id})` } : undefined,
            }),
            h('path', {
              d: strokePath(stroke),
              className: 'dsh-inkboard-stroke-hit',
              onPointerDown: (event) => startStrokeEdit(event, stroke, 'move'),
              onPointerMove: moveStrokeEdit,
              onPointerUp: endStrokeEdit,
            }),
            editable ? h('circle', {
              cx: start.x, cy: start.y, r: 5, className: 'dsh-inkboard-stroke-handle',
              onPointerDown: (event) => startStrokeEdit(event, stroke, 'start'),
              onPointerMove: moveStrokeEdit,
              onPointerUp: endStrokeEdit,
            }) : null,
            editable ? h('circle', {
              cx: end.x, cy: end.y, r: 5, className: 'dsh-inkboard-stroke-handle',
              onPointerDown: (event) => startStrokeEdit(event, stroke, 'end'),
              onPointerMove: moveStrokeEdit,
              onPointerUp: endStrokeEdit,
            }) : null)
        }))
      const edgeLayer = h('svg', { className: 'dsh-inkboard-edges', width: 1, height: 1, 'aria-hidden': true },
        board.edges.map(renderEdge))

      const previewLayer = linkPreview === null
        ? null
        : (() => {
          const from = board.cards.find((card) => card.id === linkPreview.fromId)
          if (from === undefined) return null
          return h('svg', { className: 'dsh-inkboard-preview-layer', width: 1, height: 1, 'aria-hidden': true },
            h('path', {
              d: previewGeometry(from, linkPreview.point, linkPreview.anchor),
              className: 'dsh-inkboard-preview-line',
            }),
            h('circle', {
              cx: linkPreview.point.x,
              cy: linkPreview.point.y,
              r: 4.5,
              className: 'dsh-inkboard-preview-dot',
            }))
        })()

      const foldedIds = new Set()
      for (const figure of board.figures || []) {
        if (figure.template !== 'mindmap') continue
        for (const slot of Object.values(figure.slots || {})) {
          if (slot.cardId) foldedIds.add(slot.cardId)
        }
      }
      const groupLayer = (board.groups || []).slice().sort((a, b) => groupDepth(board.groups || [], a) - groupDepth(board.groups || [], b)).map((group) => {
        const frame = groupBounds(group, board.cards, board.groups || [], 28)
        if (frame === null) return null
        const tone = GROUP_TONE[group.color] || GROUP_TONE.blue
        const selected = selectedGroupId === group.id
        const editing = groupEditId === group.id
        return h('div', {
          key: group.id,
          className: 'dsh-inkboard-group' + (selected ? ' is-selected' : '') + ((group.parentId || '') !== '' ? ' is-nested' : ''),
          style: {
            left: frame.x,
            top: frame.y,
            width: frame.w,
            height: frame.h,
            background: tone.bg,
            borderColor: tone.border,
          },
          onPointerDown: (event) => {
            if (event.target && typeof event.target.closest === 'function' && event.target.closest('.dsh-inkboard-group-tools, .dsh-inkboard-group-pill') !== null) return
            startGroupDrag(event, group)
          },
          onPointerMove: moveGroupDrag,
          onPointerUp: endGroupDrag,
          onPointerCancel: endGroupDrag,
          onClick: () => {
            setSelectedGroupId(group.id)
            setSelectedCardId(null)
            setSelectedIds([])
          },
          onDoubleClick: (event) => event.stopPropagation(),
          onContextMenu: (event) => {
            event.preventDefault()
            event.stopPropagation()
          },
        },
        editing
          ? h('input', {
            className: 'dsh-inkboard-group-pill is-editing',
            style: { background: tone.pill, color: tone.ink },
            value: group.title,
            placeholder: t('groupNamePlaceholder'),
            autoFocus: true,
            onPointerDown: (event) => event.stopPropagation(),
            onChange: (event) => {
              const title = event.target.value.slice(0, 80)
              updateBoard((current) => ({
                ...current,
                groups: (current.groups || []).map((item) => (item.id === group.id ? { ...item, title } : item)),
              }))
            },
            onBlur: () => setGroupEditId(null),
            onKeyDown: (event) => {
              if (event.key === 'Enter' || event.key === 'Escape') {
                event.preventDefault()
                setGroupEditId(null)
              }
            },
          })
          : h('button', {
            type: 'button',
            className: 'dsh-inkboard-group-pill',
            style: { background: tone.pill, color: tone.ink },
            onPointerDown: (event) => event.stopPropagation(),
            onClick: (event) => {
              event.stopPropagation()
              setSelectedGroupId(group.id)
              setSelectedCardId(null)
              setSelectedIds([])
              setGroupEditId(group.id)
            },
          }, group.title.trim() || t('group')),
        selected
          ? h('div', {
            className: 'dsh-inkboard-group-tools',
            onPointerDown: (event) => event.stopPropagation(),
          }, COLORS.filter((color) => color !== 'white').map((color) => h('button', {
            key: color,
            type: 'button',
            className: 'dsh-inkboard-group-dot' + (group.color === color ? ' is-active' : ''),
            style: { background: SWATCH[color] },
            title: t('groupColor'),
            'aria-label': `${t('groupColor')} ${color}`,
            onClick: (event) => {
              event.stopPropagation()
              updateBoard((current) => ({
                ...current,
                groups: (current.groups || []).map((item) => (item.id === group.id ? { ...item, color } : item)),
              }))
            },
          })))
          : null)
      })
      const selectedMembers = selectedIds.length > 1
        ? board.cards.filter((card) => selectedIds.includes(card.id))
        : []
      const selectionFrame = groupFrame(selectedMembers, 8)
      const groupsInSelection = selectionFrame === null
        ? []
        : (board.groups || []).filter((group) => group.cardIds.some((id) => selectedIds.includes(id)))
      const presentMarks = [...presentStrokes, ...(livePresentStroke === null ? [] : [livePresentStroke])]
      const presentLayer = presentMarks.length === 0
        ? null
        : h('svg', { className: 'dsh-inkboard-present-layer', width: 1, height: 1 },
          presentMarks.map((stroke) => h('path', {
            key: stroke.id,
            d: strokePath(stroke),
            className: 'dsh-inkboard-present-stroke' + (stroke.tool === 'marker' ? ' is-marker' : ' is-pen'),
          })))
      const world = h('div', {
        ref: worldRef,
        className: 'dsh-inkboard-world',
        style: { transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.zoom})` },
      }, groupLayer, figureLayer, strokeLayer, edgeLayer, board.cards.filter((card) => !foldedIds.has(card.id)).map(renderCard), presentLayer, previewLayer,
        dragGuides.map((guide) => h('div', {
          key: guide.axis + guide.at,
          className: 'dsh-inkboard-guide is-' + guide.axis,
          style: guide.axis === 'x' ? { left: guide.at } : { top: guide.at },
        })),
        marquee === null ? null : h('div', {
          className: 'dsh-inkboard-marquee',
          style: {
            left: Math.min(marquee.x, marquee.x + marquee.w),
            top: Math.min(marquee.y, marquee.y + marquee.h),
            width: Math.abs(marquee.w),
            height: Math.abs(marquee.h),
          },
        }))

      const emptyState = board.cards.length === 0
        ? h('div', { className: 'dsh-inkboard-empty' },
          h(IconBoard, { size: 28 }),
          h('div', { className: 'dsh-inkboard-empty-title' }, t('emptyTitle')),
          h('div', { className: 'dsh-inkboard-empty-hint' }, t('emptyHint')))
        : null

      const connectBadge = mode === 'connect' && connectHint !== ''
        ? h('div', { className: 'dsh-inkboard-connect-hint' },
          h(IconLink, { size: 12 }),
          h('span', null, connectHint))
        : null
      const presentBadge = presentOn
        ? h('div', { className: 'dsh-inkboard-present-hint' },
          h(DrawGlyph, { size: 12, tool: 'marker' }),
          h('span', null, t('presentBadge')))
        : null

      const canvas = h('div', {
        ref: canvasRef,
        className: 'dsh-inkboard-canvas' + (panning ? ' is-panning' : '') + (spaceHeld ? ' is-hand' : '') + (mode === 'connect' ? ' is-connecting' : '') + (drawOn && !(shapeTool === '' && drawTool === 'select') ? ' is-drawing' : '') + (drawOn && shapeTool === '' && drawTool === 'select' ? ' is-selecting' : '') + (presentOn && presentTool !== 'select' ? ' is-presenting' : '') + (presentOn && presentTool === 'select' ? ' is-present-select' : ''),
        tabIndex: -1,
        onPointerDown: startPan,
        onPointerMove: movePan,
        onPointerUp: endPan,
        onPointerCancel: endPan,
        onDoubleClick: onCanvasDoubleClick,
        onContextMenu: onCanvasContextMenu,
      }, world, emptyState, connectBadge, presentBadge, lineToolbar, menuView, assistantView,
        extractGhost === null
          ? null
          : h('div', {
            className: 'dsh-inkboard-extract-ghost',
            style: { left: extractGhost.x + 12, top: extractGhost.y + 12 },
          }, extractGhost.text),
        selectionFrame === null
          ? null
          : h('div', {
            className: 'dsh-inkboard-selection-bar',
            style: {
              left: view.x + selectionFrame.x * view.zoom,
              top: Math.max(8, view.y + selectionFrame.y * view.zoom - 44),
            },
            onPointerDown: (event) => event.stopPropagation(),
            onDoubleClick: (event) => event.stopPropagation(),
          },
          h('button', {
            type: 'button',
            className: 'dsh-inkboard-selection-action',
            onClick: createGroup,
          }, groupsInSelection.length > 0 ? t('wrapGroup') : t('group')),
          groupsInSelection.length > 1
            ? h('button', {
              type: 'button',
              className: 'dsh-inkboard-selection-action is-quiet',
              onClick: mergeGroups,
            }, t('mergeGroups'))
            : null),
        h('div', {
          className: 'dsh-inkboard-corner',
          onPointerDown: (event) => event.stopPropagation(),
          onDoubleClick: (event) => event.stopPropagation(),
        },
        h('span', { className: 'dsh-inkboard-status is-' + saveState, title: saveLabel },
          h('span', { className: 'dsh-inkboard-status-dot' }),
          h('span', { className: 'dsh-inkboard-status-label' }, saveLabel)),
        h('div', { className: 'dsh-inkboard-zoom' },
          h('button', {
            type: 'button', className: 'dsh-inkboard-zoom-btn', title: t('zoomOut'), 'aria-label': t('zoomOut'),
            onClick: () => zoomBy(1 / 1.2),
          }, h(IconMinus, { size: 14 })),
          h('span', { className: 'dsh-inkboard-zoom-value' }, `${Math.round(view.zoom * 100)}%`),
          h('button', {
            type: 'button', className: 'dsh-inkboard-zoom-btn', title: t('zoomIn'), 'aria-label': t('zoomIn'),
            onClick: () => zoomBy(1.2),
          }, h(IconPlus, { size: 14 })),
          h('button', {
            type: 'button', className: 'dsh-inkboard-zoom-btn', title: t('zoomReset'), 'aria-label': t('zoomReset'),
            onClick: resetView,
          }, h(IconTarget, { size: 14 })))))

      const importRows = h('div', { className: 'dsh-inkboard-import-list' },
        importFiltered.map((item) => h('label', {
          key: item.id,
          className: 'dsh-inkboard-import-row',
        },
        h('input', {
          type: 'checkbox',
          checked: importSelected.includes(item.id),
          onChange: () => toggleImportBoard(item.id),
        }),
        h('span', { className: 'dsh-inkboard-import-row-main' },
          h('span', { className: 'dsh-inkboard-import-row-title' }, item.name),
          h('span', { className: 'dsh-inkboard-import-row-meta' },
            `${item.cardCount} ${t('importCardMeta')}`
            + (item.nestedCount > 0 ? ` · ${item.nestedCount} ${t('importNestedMeta')}` : ''))),
        h('span', { className: 'dsh-inkboard-import-row-date' }, formatImportDate(item.lastEdited)))))

      const importBody = importLoading
        ? h('div', { className: 'dsh-inkboard-import-message' }, t('importLoading'))
        : importError !== ''
          ? h('div', { className: 'dsh-inkboard-import-message is-error' }, importError)
          : importFiltered.length === 0
            ? h('div', { className: 'dsh-inkboard-import-message' }, t('importNone'))
            : importRows

      const importDialog = importOpen
        ? h('div', {
          className: 'dsh-inkboard-import-overlay',
          onPointerDown: (event) => {
            if (event.target === event.currentTarget) setImportOpen(false)
          },
        },
        h('div', {
          className: 'dsh-inkboard-import-dialog',
          onPointerDown: (event) => event.stopPropagation(),
        },
        h('div', { className: 'dsh-inkboard-import-head' },
          h('div', { className: 'dsh-inkboard-import-head-copy' },
            h('div', { className: 'dsh-inkboard-import-title' }, t('importTitle')),
            h('div', { className: 'dsh-inkboard-import-hint' }, t('importHint'))),
          h('button', {
            type: 'button', className: 'dsh-inkboard-icon-btn', title: t('close'),
            onClick: () => setImportOpen(false),
          }, h(IconClose, { size: 14 }))),
        h('div', { className: 'dsh-inkboard-import-search' },
          h('input', {
            className: 'dsh-inkboard-input',
            value: importQuery,
            placeholder: t('importSearch'),
            'aria-label': t('importSearch'),
            onChange: (event) => setImportQuery(event.target.value),
          })),
        h('div', { className: 'dsh-inkboard-import-tools' },
          h('button', {
            type: 'button', className: 'dsh-inkboard-btn',
            disabled: importLoading || importFiltered.length === 0,
            onClick: toggleAllImport,
          }, t('importSelectAll')),
          h('button', {
            type: 'button', className: 'dsh-inkboard-btn',
            disabled: importSelected.length === 0,
            onClick: () => setImportSelected([]),
          }, t('importClear'))),
        h('div', { className: 'dsh-inkboard-import-body' }, importBody),
        h('div', { className: 'dsh-inkboard-import-foot' },
          h('span', { className: 'dsh-inkboard-import-count' },
            t('importSelectedCount').replace('{n}', String(importSelected.length))),
          h('div', { className: 'dsh-inkboard-import-actions' },
            h('button', {
              type: 'button', className: 'dsh-inkboard-btn',
              onClick: () => setImportOpen(false),
            }, t('importCancel')),
            h('button', {
              type: 'button', className: 'dsh-inkboard-btn is-primary',
              disabled: importBusy || importSelected.length === 0,
              onClick: runImport,
            }, importBusy ? t('importRunning') : t('importRun'))))))
        : null

      const changelogDoneEntries = CHANGELOG.filter((entry) => entry.state === 'done')
      const changelogPlannedEntries = CHANGELOG.filter((entry) => entry.state === 'planned')
      const changelogEntries = changelogTab === 'planned' ? changelogPlannedEntries : changelogDoneEntries
      const renderChangelogEntry = (entry) => h('section', {
        key: entry.when + entry.title,
        className: 'dsh-inkboard-changelog-entry is-' + entry.state,
      },
      h('div', { className: 'dsh-inkboard-changelog-entry-head' },
        entry.version
          ? h('span', { className: 'dsh-inkboard-changelog-version' }, 'V' + entry.version)
          : null,
        h('span', { className: 'dsh-inkboard-changelog-date' }, entry.when),
        entry.kind && CHANGELOG_KINDS[entry.kind]
          ? h('span', { className: 'dsh-inkboard-changelog-kind is-' + entry.kind }, t(CHANGELOG_KINDS[entry.kind]))
          : null,
        h('span', { className: 'dsh-inkboard-changelog-state' },
          entry.state === 'planned' ? t('changelogPlanned') : t('changelogDone'))),
      h('div', { className: 'dsh-inkboard-changelog-entry-title' }, entry.title),
      entry.note === undefined
        ? null
        : h('div', { className: 'dsh-inkboard-changelog-entry-note' }, entry.note),
      h('ul', { className: 'dsh-inkboard-changelog-items' },
        entry.items.map(([name, text]) => h('li', { key: name },
          h('strong', null, name),
          h('span', null, text)))))

      const changelogDrawer = h('aside', {
        id: 'inkboard-changelog-drawer',
        className: 'dsh-inkboard-changelog-drawer' + (changelogOpen ? ' is-open' : ''),
        role: 'complementary',
        'aria-label': t('changelogTitle'),
        'aria-hidden': changelogOpen ? undefined : 'true',
        onPointerDown: (event) => event.stopPropagation(),
      },
      h('div', { className: 'dsh-inkboard-changelog-head' },
        h('div', { className: 'dsh-inkboard-changelog-heading' },
          h('span', { className: 'dsh-inkboard-changelog-icon' }, h(IconHistory, { size: 16 })),
          h('div', null,
            h('div', { className: 'dsh-inkboard-changelog-title' },
              t('changelogTitle'),
              h('span', { className: 'dsh-inkboard-changelog-current' }, 'V' + APP_VERSION)),
            h('div', { className: 'dsh-inkboard-changelog-subtitle' }, t('changelogSubtitle')))),
        h('button', {
          type: 'button', className: 'dsh-inkboard-icon-btn',
          title: t('changelogCollapse'), 'aria-label': t('changelogCollapse'),
          onClick: () => setChangelogOpen(false),
        }, h(IconChevronsRight, { size: 15 }))),
      h('div', {
        className: 'dsh-inkboard-changelog-tabs',
        role: 'tablist',
        'aria-label': t('changelogTitle'),
      },
      h('button', {
        id: 'inkboard-changelog-tab-done',
        type: 'button',
        role: 'tab',
        'aria-selected': changelogTab === 'done',
        className: 'dsh-inkboard-changelog-tab' + (changelogTab === 'done' ? ' is-active' : ''),
        onClick: () => setChangelogTab('done'),
      }, h('span', null, t('changelogDone')), h('span', { className: 'dsh-inkboard-changelog-tab-count' }, String(changelogDoneEntries.length))),
      h('button', {
        id: 'inkboard-changelog-tab-planned',
        type: 'button',
        role: 'tab',
        'aria-selected': changelogTab === 'planned',
        className: 'dsh-inkboard-changelog-tab' + (changelogTab === 'planned' ? ' is-active' : ''),
        onClick: () => setChangelogTab('planned'),
      }, h('span', null, t('changelogPlanned')), h('span', { className: 'dsh-inkboard-changelog-tab-count' }, String(changelogPlannedEntries.length)))),
      h('div', {
        className: 'dsh-inkboard-changelog-body',
        role: 'tabpanel',
        'aria-labelledby': 'inkboard-changelog-tab-' + changelogTab,
      },
      h('div', { className: 'dsh-inkboard-changelog-intro' },
        changelogTab === 'planned' ? t('changelogPlannedIntro') : t('changelogIntro')),
      changelogEntries.length === 0
        ? h('div', { className: 'dsh-inkboard-changelog-empty' }, t('changelogEmpty'))
        : h('div', { className: 'dsh-inkboard-changelog-timeline', key: changelogTab },
          changelogEntries.map(renderChangelogEntry))),
      h('div', { className: 'dsh-inkboard-changelog-foot' },
        h('span', { className: 'dsh-inkboard-changelog-foot-hint' }, t('changelogFooter'))))

      const noticeView = notice === ''
        ? null
        : h('div', { className: 'dsh-inkboard-notice' }, notice)

      const ontologyView = !ontologyOpen || doc === null
        ? null
        : (() => {
          const boardById = new Map(doc.boards.map((item) => [item.id, item]))
          const questions = []
          for (const item of doc.boards) {
            if (item.id === doc.rootId) continue
            for (const card of item.cards) {
              if (card.type === 'question') questions.push({ card, boardId: item.id })
            }
          }
          const byId = new Map(questions.map((item) => [item.card.id, item]))
          const children = new Map()
          for (const item of questions) {
            const parent = byId.has(item.card.parentQuestionId) ? item.card.parentQuestionId : ''
            if (!children.has(parent)) children.set(parent, [])
            children.get(parent).push(item)
          }
          const placed = new Map()
          const placeTree = (item, depth, y) => {
            placed.set(item.card.id, { x: 48 + depth * 280, y })
            let next = y + 64
            for (const child of children.get(item.card.id) || []) next = placeTree(child, depth + 1, next)
            return Math.max(y + 64, next)
          }
          let cursor = 36
          for (const item of children.get('') || []) cursor = placeTree(item, 0, cursor) + 28
          const lines = []
          for (const item of questions) {
            const from = placed.get(item.card.id)
            const parent = placed.get(item.card.parentQuestionId)
            if (from !== undefined && parent !== undefined) lines.push({ from, to: parent, kind: 'hang' })
            for (const id of Array.isArray(item.card.mentions) ? item.card.mentions : []) {
              const to = placed.get(id)
              if (from !== undefined && to !== undefined && id !== item.card.id) lines.push({ from, to, kind: 'mention' })
            }
          }
          const width = Math.max(640, ...[...placed.values()].map((point) => point.x + 260))
          const height = Math.max(360, cursor + 40)
          const boxOf = (boardId) => {
            const board = boardById.get(boardId)
            return board === undefined ? '' : (board.title || t('untitled'))
          }
          return h('div', { className: 'dsh-inkboard-ontology', onPointerDown: (event) => event.stopPropagation() },
            h('div', { className: 'dsh-inkboard-ontology-bar' },
              h('strong', null, t('ontology')),
              h('span', null, `${questions.length} 个问题 · ${lines.length} 条线`)),
            questions.length === 0
              ? h('div', { className: 'dsh-inkboard-ontology-empty' }, t('ontologyEmpty'))
              : h('div', { className: 'dsh-inkboard-ontology-scroll' },
                h('div', { className: 'dsh-inkboard-ontology-sheet', style: { width, height } },
                  h('svg', { className: 'dsh-inkboard-ontology-lines', width, height },
                    lines.map((line, index) => h('line', {
                      key: index,
                      x1: line.from.x + 8, y1: line.from.y + 16, x2: line.to.x + 8, y2: line.to.y + 16,
                      className: 'is-' + line.kind,
                    }))),
                  questions.map((item) => {
                    const at = placed.get(item.card.id)
                    if (at === undefined) return null
                    return h('button', {
                      key: item.card.id,
                      type: 'button',
                      className: 'dsh-inkboard-ontology-node' + (item.card.parentQuestionId ? '' : ' is-root'),
                      style: { left: at.x, top: at.y },
                      onClick: () => { setOntologyOpen(false); openQuestion(item) },
                    },
                    h('span', { className: 'dsh-inkboard-ontology-node-title' }, item.card.title || t('untitled')),
                    h('span', { className: 'dsh-inkboard-ontology-node-box' }, boxOf(item.boardId)))
                  }))))
        })()

      const questions = []
      for (const item of doc.boards) {
        for (const card of item.cards) {
          if (card.type === 'question') questions.push({ card, boardId: item.id })
        }
      }
      const questionNodes = questions.filter((item) => !item.card.parentQuestionId)
      const questionLinks = (card) => {
        const seen = new Set()
        const links = []
        for (const item of doc.boards) {
          for (const other of item.cards) {
            if (other.id === card.id || other.type !== 'question' || seen.has(other.id)) continue
            const mentions = Array.isArray(other.mentions) ? other.mentions : []
            const back = Array.isArray(card.mentions) ? card.mentions : []
            if (!mentions.includes(card.id) && !back.includes(other.id)) continue
            seen.add(other.id)
            links.push({ card: other, boardId: item.id })
          }
        }
        return links.slice(0, 6)
      }
      const questionRow = (item, child) => h('div', {
        key: item.card.id,
        className: 'dsh-inkboard-question-row' + (child ? ' is-child' : '') + (questionDropId === item.card.id ? ' is-drop' : ''),
        'data-inkboard-question': item.card.id,
        onDragOver: (event) => {
          event.preventDefault()
          setQuestionDropId(item.card.id)
        },
        onDragLeave: () => setQuestionDropId((current) => current === item.card.id ? null : current),
        onDrop: (event) => {
          event.preventDefault()
          setQuestionDropId(null)
          hangOnQuestion(event.dataTransfer.getData('text/inkboard-card') || questionDragRef.current, item.card.id)
        },
      },
      h('button', {
        type: 'button',
        draggable: true,
        className: 'dsh-inkboard-question' + (selectedCardId === item.card.id ? ' is-active' : ''),
        onDragStart: (event) => {
          questionDragRef.current = item.card.id
          event.dataTransfer.setData('text/inkboard-card', item.card.id)
          event.dataTransfer.effectAllowed = 'move'
        },
        onClick: () => openQuestion(item),
      }, item.card.title || t('untitled')),
      questionLinks(item.card).map((link) => h('button', {
        key: 'at-' + link.card.id,
        type: 'button',
        className: 'dsh-inkboard-question-link',
        title: link.card.title || t('untitled'),
        onClick: () => openQuestion(link),
      }, '@ ' + (link.card.title || t('untitled')))),
      h('button', {
        type: 'button',
        className: 'dsh-inkboard-question-add',
        title: t('newQuestion'),
        'aria-label': t('newQuestion'),
        onClick: (event) => {
          event.stopPropagation()
          addQuestion(item.card.id)
        },
      }, '+'))
      const questionCount = questions.length
      /* 问题树是索引，不该一直占着画布。默认收成左边一条，点开才展开。 */
      const questionTree = questionsOpen
        ? h('aside', { className: 'dsh-inkboard-questions' },
          h('div', { className: 'dsh-inkboard-questions-head' },
            h('div', { className: 'dsh-inkboard-questions-title' },
              t('questionTree'),
              questionCount > 0 ? h('span', { className: 'dsh-inkboard-questions-count' }, String(questionCount)) : null),
            h('div', { className: 'dsh-inkboard-questions-tools' },
              h('button', {
                type: 'button',
                className: 'dsh-inkboard-question-add',
                title: t('newQuestion'),
                'aria-label': t('newQuestion'),
                onClick: () => addQuestion(''),
              }, '+'),
              h('button', {
                type: 'button',
                className: 'dsh-inkboard-questions-collapse',
                title: t('questionCollapse'),
                'aria-label': t('questionCollapse'),
                onClick: () => setQuestionsOpen(false),
              }, h(IconChevronsRight, { size: 13 })))),
          questionCount === 0
            ? h('button', {
              type: 'button',
              className: 'dsh-inkboard-questions-empty',
              onClick: () => addQuestion(''),
            }, t('questionEmptyHint'))
            : questionNodes.map((item) => {
              const branch = (node, depth) => h('div', {
                key: node.card.id,
                className: 'dsh-inkboard-question-branch' + (depth > 0 ? ' is-nested' : ''),
              },
              questionRow(node, depth > 0),
              depth >= 2
                ? null
                : questions.filter((child) => child.card.parentQuestionId === node.card.id).map((child) => branch(child, depth + 1)))
              return branch(item, 0)
            }))
        : h('aside', { className: 'dsh-inkboard-questions is-collapsed' },
          h('button', {
            type: 'button',
            className: 'dsh-inkboard-questions-rail',
            title: t('questionExpand'),
            'aria-label': t('questionExpand'),
            onClick: () => setQuestionsOpen(true),
          },
          h('span', { className: 'dsh-inkboard-questions-rail-label' }, t('questionTree')),
          questionCount > 0 ? h('span', { className: 'dsh-inkboard-questions-count' }, String(questionCount)) : null))
      const selectedFigure = (board.figures || []).find((item) => item.id === selectedFigureId) || null
      const figureInspector = selectedFigure === null
        ? null
        : h('aside', { className: 'dsh-inkboard-inspector' },
          h('div', { className: 'dsh-inkboard-inspector-head' }, h('span', { className: 'dsh-inkboard-kicker' }, t('modelTool'))),
          h('input', {
            className: 'dsh-inkboard-input is-title',
            value: selectedFigure.title,
            placeholder: t('modelTool'),
            onChange: (event) => updateBoard((current) => ({
              ...current,
              figures: current.figures.map((item) => item.id === selectedFigure.id ? { ...item, title: event.target.value.slice(0, 120) } : item),
            })),
          }),
          Object.keys(selectedFigure.slots).map((key) => h('input', {
            key,
            className: 'dsh-inkboard-input',
            value: selectedFigure.slots[key].label,
            placeholder: key,
            'aria-label': key,
            onChange: (event) => updateBoard((current) => ({
              ...current,
              figures: current.figures.map((item) => item.id === selectedFigure.id ? {
                ...item,
                slots: { ...item.slots, [key]: { ...item.slots[key], label: event.target.value.slice(0, 80) } },
              } : item),
            })),
          })),
          h('div', { className: 'dsh-inkboard-inspector-actions' },
            h('button', { type: 'button', className: 'dsh-inkboard-btn', onClick: () => saveFigureToLibrary(selectedFigure) }, t('saveModel')),
            h('button', {
              type: 'button',
              className: 'dsh-inkboard-btn is-danger',
              onClick: () => {
                updateBoard((current) => ({ ...current, figures: current.figures.filter((item) => item.id !== selectedFigure.id) }))
                setSelectedFigureId(null)
              },
            }, t('deleteFigure'))))
      const reuseDialog = reusePrompt === null
        ? null
        : h('div', { className: 'dsh-inkboard-dialog' },
          h('div', { className: 'dsh-inkboard-dialog-card' },
            h('div', { className: 'dsh-inkboard-dialog-title' }, t('reuseTitle')),
            h('div', { className: 'dsh-inkboard-dialog-actions' },
              h('button', { type: 'button', className: 'dsh-inkboard-btn is-primary', onClick: () => acceptReuse(true) }, t('reuseUse')),
              h('button', { type: 'button', className: 'dsh-inkboard-btn', onClick: () => acceptReuse(false) }, t('reuseCreate')))))
      const decomposeDialog = decomposeOpen
        ? h('div', { className: 'dsh-inkboard-dialog' },
          h('div', { className: 'dsh-inkboard-dialog-card' },
            h('div', { className: 'dsh-inkboard-dialog-title' }, t('decompose')),
            h('p', { className: 'dsh-inkboard-dialog-copy' }, t('decomposeHint')),
            h('textarea', {
              className: 'dsh-inkboard-textarea',
              value: decomposeText,
              placeholder: t('decomposeHint'),
              onChange: (event) => setDecomposeText(event.target.value.slice(0, 4000)),
            }),
            decomposeDraft === null
              ? null
              : h('div', { className: 'dsh-inkboard-draft' },
                [decomposeDraft.question, ...(decomposeDraft.cards || [])].filter(Boolean).map((item, index) => h('div', {
                  key: index,
                }, `${t(item.type === 'question' ? 'typeQuestion' : 'type' + String(item.type || 'concept').charAt(0).toUpperCase() + String(item.type || 'concept').slice(1))} · ${item.title}`))),
            h('div', { className: 'dsh-inkboard-dialog-actions' },
              h('button', { type: 'button', className: 'dsh-inkboard-btn', onClick: () => setDecomposeOpen(false) }, t('decomposeCancel')),
              decomposeDraft === null
                ? h('button', { type: 'button', className: 'dsh-inkboard-btn is-primary', disabled: decomposeBusy, onClick: () => { void requestDecompose() } }, t('decompose'))
                : h('button', { type: 'button', className: 'dsh-inkboard-btn is-primary', onClick: confirmDecompose }, t('decomposeConfirm')))))
        : null
      const strokeDock = selectedStrokeId === null
        ? null
        : h('aside', { className: 'dsh-inkboard-draw-dock' },
          h('button', {
            type: 'button',
            className: 'dsh-inkboard-draw-tool',
            title: t('strokeEditHint'),
            'aria-label': t('deleteStroke'),
            onClick: () => {
              updateBoard((current) => ({ ...current, strokes: (current.strokes || []).filter((stroke) => stroke.id !== selectedStrokeId) }))
              setSelectedStrokeId(null)
            },
          }, h(IconTrash, { size: 16 })))
      const tidyDock = tidyOn
        ? h('aside', { className: 'dsh-inkboard-draw-dock is-tidy' },
          [['grid', 'tidyGrid', 'tidyGridHint'], ['catalog', 'tidyCatalog', 'tidyCatalogHint'], ['tree', 'tidyTree', 'tidyTreeHint']].map(([kind, label, hint]) => h('button', {
            key: kind,
            type: 'button',
            className: 'dsh-inkboard-tidy-mode' + (tidyMode === kind ? ' is-active' : ''),
            title: t(hint),
            'aria-label': t(label),
            'aria-pressed': tidyMode === kind,
            onClick: () => applyLayout(kind),
          }, h('span', null, t(label)))),
          layoutMarked === board?.id
            ? h('span', { className: 'dsh-inkboard-draw-sep' })
            : null,
          layoutMarked === board?.id
            ? h('button', {
              type: 'button',
              className: 'dsh-inkboard-tidy-mode',
              title: t('tidyRestore'),
              'aria-label': t('tidyRestore'),
              onClick: () => applyLayout('restore'),
            }, h('span', null, t('tidyRestore')))
            : null)
        : null
      const drawDock = drawOn
        ? h('aside', { className: 'dsh-inkboard-draw-dock' },
          [['select', 'drawSelect'], ['pen', 'drawPen'], ['line', 'drawLine'], ['arrow', 'drawArrow'], ['eraser', 'drawEraser']]
            .map(([tool, key]) => h('button', {
              key: tool,
              type: 'button',
              className: 'dsh-inkboard-draw-tool' + (shapeTool === '' && drawTool === tool ? ' is-active' : ''),
              title: t(key),
              'aria-label': t(key),
              'aria-pressed': shapeTool === '' && drawTool === tool,
              onClick: () => { setDrawTool(tool); setShapeTool('') },
            }, h(DrawGlyph, { tool }))),
          h('span', { className: 'dsh-inkboard-draw-sep' }),
          SHAPES.map((shape) => h('button', {
            key: 'shape-' + shape,
            type: 'button',
            className: 'dsh-inkboard-draw-tool' + (shapeTool === shape ? ' is-active' : ''),
            title: t('shape' + shape.charAt(0).toUpperCase() + shape.slice(1)),
            'aria-label': t('shape' + shape.charAt(0).toUpperCase() + shape.slice(1)),
            'aria-pressed': shapeTool === shape,
            onClick: () => setShapeTool(shape),
          }, h(ShapeGlyph, { shape, size: 18, active: shapeTool === shape }))),
          h('span', { className: 'dsh-inkboard-draw-sep' }),
          [['mindmap', 'modelMindmap'], ['matrix-2', 'modelMatrix'], ['pyramid-3', 'modelPyramid3'], ['pyramid-4', 'modelPyramid4'], ['triangle', 'modelTriangle']]
            .map(([template, key]) => h('button', {
              key: 'model-' + template,
              type: 'button',
              className: 'dsh-inkboard-draw-tool',
              title: t(key),
              'aria-label': t(key),
              onClick: () => addFigure(template),
            }, h(FigureGlyph, { template }))),
          (doc.modelLibrary || []).length === 0
            ? null
            : h('span', { className: 'dsh-inkboard-draw-sep' }),
          (doc.modelLibrary || []).map((item) => h('button', {
            key: 'lib-' + item.id,
            type: 'button',
            className: 'dsh-inkboard-draw-tool is-saved',
            title: item.title || t('modelTool'),
            'aria-label': item.title || t('modelTool'),
            onClick: () => addFigure(item.template, item.id),
          }, h(FigureGlyph, { template: item.template }), h('span', { className: 'dsh-inkboard-draw-mark' }))))
        : null
      const presentDock = presentOn
        ? h('aside', { className: 'dsh-inkboard-draw-dock is-present' },
          [['select', 'presentSelect'], ['marker', 'presentMarker'], ['pen', 'presentPen'], ['eraser', 'presentEraser']]
            .map(([tool, key]) => h('button', {
              key: tool,
              type: 'button',
              className: 'dsh-inkboard-draw-tool' + (presentTool === tool ? ' is-active' : ''),
              title: t(key),
              'aria-label': t(key),
              'aria-pressed': presentTool === tool,
              onClick: () => setPresentTool(tool),
            }, h(DrawGlyph, { tool }))),
          h('span', { className: 'dsh-inkboard-draw-sep' }),
          h('button', {
            type: 'button',
            className: 'dsh-inkboard-draw-tool',
            title: t('presentExit'),
            'aria-label': t('presentExit'),
            onClick: exitPresent,
          }, h(IconClose, { size: 16 })))
        : null
      const wereadConnected = sourcesStatus?.weread?.configured === true
      const wereadStatusHint = sourcesStatus?.weread?.hint ?? ''
      const githubConnected = sourcesStatus?.github?.configured === true
      const githubStatusHint = sourcesStatus?.github?.hint ?? ''
      const githubSetup = githubSetupOpen === null ? !githubConnected : githubSetupOpen
      const getnoteConnected = sourcesStatus?.getnote?.configured === true
      const getnoteStatusHint = sourcesStatus?.getnote?.hint ?? ''
      const getnoteSetup = getnoteSetupOpen === null ? !getnoteConnected : getnoteSetupOpen
      const bookFilter = wereadQuery.trim().toLowerCase()
      const bookPulled = (item) => (doc?.boards ?? []).some((board) => board.title === item.title) || Number(item.pulledAt) > 0
      const whenOf = (stamp) => {
        const at = Number(stamp) || 0
        if (at <= 0) return ''
        const date = new Date(at)
        const month = date.getMonth() + 1
        const day = date.getDate()
        const hour = String(date.getHours()).padStart(2, '0')
        const minute = String(date.getMinutes()).padStart(2, '0')
        return `${month}/${day} ${hour}:${minute}`
      }
      const searchedBooks = (wereadBooks ?? []).filter((item) => bookFilter === ''
        || String(item.title).toLowerCase().includes(bookFilter)
        || String(item.author).toLowerCase().includes(bookFilter))
      const freshBooks = searchedBooks.filter((item) => !bookPulled(item))
      const doneBooks = searchedBooks.filter((item) => bookPulled(item))
      const visibleBooks = shelfTab === 'done' ? doneBooks : shelfTab === 'all' ? searchedBooks : freshBooks
      const toggleBook = (id) => setWereadSelected((current) => (
        current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
      ))

      const selectedBooks = (wereadBooks ?? []).filter((item) => wereadSelected.includes(item.bookId))
      const cardsOf = (item) => (pullHighlights ? item.highlights : 0) + (pullThoughts ? item.thoughts : 0)
      const previewCards = selectedBooks.reduce((sum, item) => sum + cardsOf(item), 0)
      /* 配置是一次性的：连上之后默认收起，把位置让给「选书 → 同步」。 */
      const setupOpen = wereadSetupOpen === null ? !wereadConnected : wereadSetupOpen

      const bookList = wereadBooks === null
        ? null
        : visibleBooks.length === 0
          ? h('div', { className: 'dsh-inkboard-source-hint' }, t('sourcesBooksEmpty'))
          : h('div', { className: 'dsh-inkboard-source-books' },
            visibleBooks.slice(0, 200).map((item) => {
              const pulled = bookPulled(item)
              const picked = wereadSelected.includes(item.bookId)
              const pulledWhen = whenOf(item.pulledAt)
              const noteWhen = whenOf((Number(item.sort) || 0) * 1000)
              return h('button', {
                key: item.bookId,
                type: 'button',
                className: 'dsh-inkboard-shelf-card' + (picked ? ' is-picked' : '') + (pulled ? ' is-pulled' : ''),
                'aria-pressed': picked,
                onClick: () => toggleBook(item.bookId),
              },
              h('span', { className: 'dsh-inkboard-shelf-cover' },
                item.hasCover
                  ? h('img', {
                    src: `${WEREAD_API}/cover/${encodeURIComponent(item.bookId)}`,
                    alt: '',
                    draggable: false,
                    onError: (event) => { event.currentTarget.hidden = true },
                  })
                  : null,
                h('span', { className: 'dsh-inkboard-shelf-letter' }, item.title.slice(0, 1) || '书'),
                pulled ? h('span', { className: 'dsh-inkboard-shelf-badge' }, t('sourcesPulledBadge')) : null,
                picked ? h('span', { className: 'dsh-inkboard-shelf-check' }, '✓') : null),
              h('span', { className: 'dsh-inkboard-shelf-title' }, item.title),
              h('span', { className: 'dsh-inkboard-shelf-meta' },
                [
                  item.author,
                  `${t('sourcesHighlights')} ${item.highlights}`,
                  `${t('sourcesThoughts')} ${item.thoughts}`,
                  item.bookmarks > 0 ? `${t('sourcesBookmarks')} ${item.bookmarks}` : '',
                  pulledWhen !== '' ? t('sourcesPulledAt').replace('{when}', pulledWhen) : '',
                  noteWhen !== '' ? t('sourcesNoteAt').replace('{when}', noteWhen) : '',
                ].filter((part) => part !== '').join(' · ')))
            }))

      const setupBlock = h('div', { className: 'dsh-inkboard-source-setup' },
        h('div', { className: 'dsh-inkboard-source-block' },
          h('div', { className: 'dsh-inkboard-source-label' }, t('sourcesStep1')),
          h('div', { className: 'dsh-inkboard-code' },
            h('code', null, 'npx skills add Tencent/WeChatReading -g'),
            h('button', {
              type: 'button', className: 'dsh-inkboard-icon-btn',
              title: t('sourcesCopy'), 'aria-label': t('sourcesCopy'),
              onClick: () => void copyText('npx skills add Tencent/WeChatReading -g', 'skill'),
            }, h(IconCopy, { size: 13 }))),
          h('div', { className: 'dsh-inkboard-source-hint' },
            copiedHint === 'skill' ? t('sourcesCopied') : t('sourcesStep1Hint'))),
        h('div', { className: 'dsh-inkboard-source-block' },
          h('div', { className: 'dsh-inkboard-source-label' }, t('sourcesStep2')),
          h('div', { className: 'dsh-inkboard-source-row' },
            h('input', {
              className: 'dsh-inkboard-input',
              placeholder: t('sourcesKeyPlaceholder'),
              value: wereadKeyDraft,
              onChange: (event) => setWereadKeyDraft(event.target.value),
              onKeyDown: (event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                void saveWereadKey()
              },
            }),
            h('button', {
              type: 'button', className: 'dsh-inkboard-btn is-primary',
              disabled: wereadBusy === 'save',
              onClick: () => void saveWereadKey(),
            }, wereadBusy === 'save' ? t('saveSaving') : t('sourcesSaveKey'))),
          h('div', { className: 'dsh-inkboard-source-row' },
            h('a', {
              className: 'dsh-inkboard-source-link',
              href: 'https://weread.qq.com/r/weread-skills',
              target: '_blank',
              rel: 'noreferrer',
            }, t('sourcesOpenPage'))),
          h('div', { className: 'dsh-inkboard-source-hint' }, t('sourcesStep2Hint'))))

      const connectionRow = h('div', { className: 'dsh-inkboard-source-row is-between' },
        h('span', { className: 'dsh-inkboard-source-key' },
          wereadConnected ? wereadStatusHint : t('sourcesWereadOff')),
        h('div', { className: 'dsh-inkboard-source-actions' },
          wereadConnected
            ? h('button', {
              type: 'button', className: 'dsh-inkboard-btn',
              onClick: () => setWereadSetupOpen(!setupOpen),
            }, setupOpen ? t('sourcesSetupHide') : t('sourcesSetup'))
            : null,
          wereadConnected
            ? h('button', {
              type: 'button', className: 'dsh-inkboard-btn',
              disabled: wereadBusy !== '',
              onClick: () => void clearWereadKey(),
            }, t('sourcesClearKey'))
            : null))

      const wereadBooksBlock = wereadConnected
        ? h('div', { className: 'dsh-inkboard-source-block is-shelf' },
          h('div', { className: 'dsh-inkboard-shelf-toolbar' },
            h('input', {
              className: 'dsh-inkboard-input',
              placeholder: t('sourcesSearchBooks'),
              value: wereadQuery,
              onChange: (event) => setWereadQuery(event.target.value),
            }),
            h('button', {
              type: 'button', className: 'dsh-inkboard-btn',
              disabled: wereadBusy !== '',
              onClick: () => void loadWereadBooks(),
            }, wereadBusy === 'books' ? t('sourcesBooksLoading') : t('sourcesBooks')),
            h('button', {
              type: 'button', className: 'dsh-inkboard-btn',
              onClick: () => setWereadSelected(visibleBooks.map((item) => item.bookId)),
            }, t('sourcesPickAll')),
            h('button', {
              type: 'button', className: 'dsh-inkboard-btn',
              onClick: () => setWereadSelected([]),
            }, t('sourcesPickNone'))),
          h('div', { className: 'dsh-inkboard-shelf-filters' },
            h('button', {
              type: 'button',
              className: 'dsh-inkboard-filter-chip' + (shelfTab === 'new' ? ' is-on' : ''),
              onClick: () => setShelfTab('new'),
            }, `${t('sourcesShelfNew')} ${freshBooks.length}`),
            h('button', {
              type: 'button',
              className: 'dsh-inkboard-filter-chip' + (shelfTab === 'done' ? ' is-on' : ''),
              onClick: () => setShelfTab('done'),
            }, `${t('sourcesShelfDone')} ${doneBooks.length}`),
            h('button', {
              type: 'button',
              className: 'dsh-inkboard-filter-chip' + (shelfTab === 'all' ? ' is-on' : ''),
              onClick: () => setShelfTab('all'),
            }, t('sourcesShelfAll')),
            h('label', { className: 'dsh-inkboard-filter-chip' },
              h('input', { type: 'checkbox', checked: pullHighlights, onChange: (event) => setPullHighlights(event.target.checked) }),
              h('span', null, t('sourcesHighlights'))),
            h('label', { className: 'dsh-inkboard-filter-chip' },
              h('input', { type: 'checkbox', checked: pullThoughts, onChange: (event) => setPullThoughts(event.target.checked) }),
              h('span', null, t('sourcesThoughts'))),
            h('label', { className: 'dsh-inkboard-filter-chip' },
              h('input', { type: 'checkbox', checked: pullPopular, onChange: (event) => setPullPopular(event.target.checked) }),
              h('span', null, t('sourcesPopular'))),
            h('label', { className: 'dsh-inkboard-filter-chip' },
              h('input', { type: 'checkbox', checked: pullReviews, onChange: (event) => setPullReviews(event.target.checked) }),
              h('span', null, t('sourcesReviews')))),
          bookList)
        : null

      const openWeread = () => {
        setWereadQuery('')
        setSourcesExpanded('weread')
        if (wereadConnected && wereadBooks === null) void loadWereadBooks()
      }
      const openGetnote = () => {
        setWereadQuery('')
        setSourcesExpanded('getnote')
        if (getnoteConnected && getnoteTopics === null) void loadGetnote(1)
      }
      const openGithub = () => {
        setWereadQuery('')
        setSourcesExpanded('github')
        if (githubConnected && githubRepos === null) void loadGithub()
      }
      const boxName = (id) => (doc?.boards ?? []).find((item) => item.id === id)?.title || '卡片盒'
      const toggleGetnoteNote = (id) => setGetnoteNotePick((current) => (
        current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
      ))
      const noteKind = (type) => ({
        audio: '录音', local_audio: '录音', class_audio: '课堂', meeting: '会议',
        link: '链接', img: '图片', image: '图片', img_text: '图片', ref: '划线', plain_text: '笔记',
      }[type] ?? '')
      const topicPulled = (item) => (doc?.boards ?? []).some((board) => board.title === item.name) || Number(item.pulledAt) > 0
      const topicQuery = wereadQuery.trim().toLowerCase()
      const searchedTopics = (getnoteTopics ?? []).filter((item) => topicQuery === ''
        || String(item.name).toLowerCase().includes(topicQuery)
        || String(item.description).toLowerCase().includes(topicQuery))
      const freshTopics = searchedTopics.filter((item) => !topicPulled(item))
      const doneTopics = searchedTopics.filter((item) => topicPulled(item))
      const visibleTopics = getnoteTab === 'done' ? doneTopics : getnoteTab === 'all' ? searchedTopics : freshTopics
      const getnoteList = !getnoteConnected || getnoteTopics === null
        ? null
        : visibleTopics.length === 0
          ? h('div', { className: 'dsh-inkboard-source-hint' }, t('sourcesGetnoteEmpty'))
          : h('div', { className: 'dsh-inkboard-source-books' },
            visibleTopics.map((item) => {
              const pulled = topicPulled(item)
              const pulledWhen = whenOf(item.pulledAt)
              return h('button', {
                key: item.id,
                type: 'button',
                className: 'dsh-inkboard-shelf-card',
                onClick: () => openGetnoteTopic(item),
              },
              h('span', { className: 'dsh-inkboard-shelf-cover' },
                h('span', { className: 'dsh-inkboard-shelf-letter' }, (item.name || '库').slice(0, 1)),
                pulled ? h('span', { className: 'dsh-inkboard-shelf-badge' }, t('sourcesPulledBadge')) : null),
              h('span', { className: 'dsh-inkboard-shelf-title' }, item.name || '未命名知识库'),
              h('span', { className: 'dsh-inkboard-shelf-meta' }, [
                t('sourcesGetnoteNotes').replace('{n}', String(item.notes || 0)),
                item.description,
                pulledWhen !== '' ? t('sourcesPulledAt').replace('{when}', pulledWhen) : '',
              ].filter((part) => part !== '').join(' · ')))
            }))
      const noteQuery = wereadQuery.trim().toLowerCase()
      const visibleNotes = (getnoteNotes ?? []).filter((item) => noteQuery === ''
        || String(item.title).toLowerCase().includes(noteQuery)
        || String(item.excerpt).toLowerCase().includes(noteQuery))
      const getnoteNoteList = getnoteOpen === null
        ? null
        : getnoteNotes === null
          ? h('div', { className: 'dsh-inkboard-source-hint' }, t('sourcesBooksLoading'))
          : visibleNotes.length === 0
            ? h('div', { className: 'dsh-inkboard-source-hint' }, t('sourcesGetnoteNoteEmpty'))
            : h('div', { className: 'dsh-inkboard-note-list' },
              visibleNotes.map((item) => {
                const picked = getnoteNotePick.includes(item.id)
                const kind = noteKind(item.type)
                return h('button', {
                  key: item.id,
                  type: 'button',
                  className: 'dsh-inkboard-note-row' + (picked ? ' is-picked' : ''),
                  'aria-pressed': picked,
                  onClick: () => toggleGetnoteNote(item.id),
                },
                h('span', { className: 'dsh-inkboard-note-check' }, picked ? '✓' : ''),
                h('span', { className: 'dsh-inkboard-note-copy' },
                  h('span', { className: 'dsh-inkboard-note-title' }, item.title || '未命名笔记'),
                  item.excerpt ? h('span', { className: 'dsh-inkboard-note-excerpt' }, item.excerpt) : null),
                kind === '' ? null : h('span', { className: 'dsh-inkboard-note-kind' + (kind === '录音' || kind === '课堂' || kind === '会议' ? ' is-audio' : '') }, kind))
              }))
      const getnoteBlock = h('div', { className: 'dsh-inkboard-source-stage' },
        getnoteError === '' ? null : h('div', { className: 'dsh-inkboard-source-error' }, getnoteError),
        getnoteConnected && !getnoteSetup
          ? null
          : h('div', { className: 'dsh-inkboard-source-setup' },
            h('div', { className: 'dsh-inkboard-source-block' },
              h('div', { className: 'dsh-inkboard-source-hint' }, t('sourcesGetnoteHint')),
              h('div', { className: 'dsh-inkboard-source-row' },
                h('textarea', {
                  className: 'dsh-inkboard-input dsh-inkboard-paste',
                  rows: 4,
                  placeholder: t('sourcesGetnotePaste'),
                  value: getnoteKeyDraft,
                  onChange: (event) => setGetnoteKeyDraft(event.target.value),
                }),
                h('button', {
                  type: 'button', className: 'dsh-inkboard-btn is-primary',
                  disabled: getnoteBusy === 'save',
                  onClick: () => void saveGetnote(),
                }, getnoteBusy === 'save' ? t('saveSaving') : t('sourcesSaveKey'))),
              h('div', { className: 'dsh-inkboard-source-row' },
                h('a', {
                  className: 'dsh-inkboard-source-link',
                  href: 'https://www.biji.com/openapi',
                  target: '_blank',
                  rel: 'noreferrer',
                }, t('sourcesGetnoteOpen'))))),
        getnoteConnected
          ? h('div', { className: 'dsh-inkboard-source-block is-shelf' },
            h('div', { className: 'dsh-inkboard-shelf-toolbar' },
              getnoteOpen === null
                ? null
                : h('button', {
                  type: 'button', className: 'dsh-inkboard-btn',
                  onClick: () => { setGetnoteOpen(null); setGetnoteNotePick([]) },
                }, t('sourcesGetnoteBack')),
              h('input', {
                className: 'dsh-inkboard-input',
                placeholder: getnoteOpen === null ? t('sourcesSearchBooks') : t('sourcesGetnoteSearchNotes'),
                value: wereadQuery,
                onChange: (event) => setWereadQuery(event.target.value),
              }),
              getnoteOpen === null
                ? h('button', {
                  type: 'button', className: 'dsh-inkboard-btn',
                  disabled: getnoteBusy !== '',
                  onClick: () => void loadGetnote(1),
                }, getnoteBusy === 'notes' ? t('sourcesBooksLoading') : t('sourcesGetnoteLoad'))
                : null),
            getnoteOpen !== null
              ? h('div', { className: 'dsh-inkboard-shelf-filters' },
                h('span', { className: 'dsh-inkboard-source-hint' }, getnoteOpen.name),
                getnoteNoteMore
                  ? h('button', {
                    type: 'button', className: 'dsh-inkboard-btn',
                    disabled: getnoteBusy !== '',
                    onClick: () => void loadTopicNotes(getnoteOpen, getnoteNotePage + 1),
                  }, getnoteBusy === 'more' ? t('sourcesBooksLoading') : t('sourcesGetnoteMore'))
                  : null)
              : h('div', { className: 'dsh-inkboard-shelf-filters' },
              h('button', {
                type: 'button',
                className: 'dsh-inkboard-filter-chip' + (getnoteTab === 'new' ? ' is-on' : ''),
                onClick: () => setGetnoteTab('new'),
              }, `${t('sourcesShelfNew')} ${freshTopics.length}`),
              h('button', {
                type: 'button',
                className: 'dsh-inkboard-filter-chip' + (getnoteTab === 'done' ? ' is-on' : ''),
                onClick: () => setGetnoteTab('done'),
              }, `${t('sourcesShelfDone')} ${doneTopics.length}`),
              h('button', {
                type: 'button',
                className: 'dsh-inkboard-filter-chip' + (getnoteTab === 'all' ? ' is-on' : ''),
                onClick: () => setGetnoteTab('all'),
              }, t('sourcesShelfAll')),
              getnoteMore
                ? h('button', {
                  type: 'button', className: 'dsh-inkboard-btn',
                  disabled: getnoteBusy !== '',
                  onClick: () => void loadGetnote(getnotePage + 1),
                }, getnoteBusy === 'more' ? t('sourcesBooksLoading') : t('sourcesGetnoteMore'))
                : null),
            getnoteOpen === null ? getnoteList : getnoteNoteList)
          : null)
      const githubPulled = (item) => (doc?.boards ?? []).some((board) => board.title === item.fullName) || Number(item.pulledAt) > 0
      const githubQuery = wereadQuery.trim().toLowerCase()
      const searchedRepos = (githubRepos ?? []).filter((item) => githubQuery === ''
        || String(item.fullName).toLowerCase().includes(githubQuery)
        || String(item.description).toLowerCase().includes(githubQuery))
      const freshRepos = searchedRepos.filter((item) => !githubPulled(item))
      const doneRepos = searchedRepos.filter((item) => githubPulled(item))
      const visibleRepos = githubTab === 'done' ? doneRepos : githubTab === 'all' ? searchedRepos : freshRepos
      const githubList = !githubConnected || githubRepos === null
        ? null
        : visibleRepos.length === 0
          ? h('div', { className: 'dsh-inkboard-source-hint' }, t('sourcesGithubEmpty'))
          : h('div', { className: 'dsh-inkboard-source-books' },
            visibleRepos.map((item) => {
              const picked = githubSelected.includes(item.fullName)
              const pulled = githubPulled(item)
              return h('button', {
                key: item.fullName,
                type: 'button',
                className: 'dsh-inkboard-shelf-card' + (picked ? ' is-picked' : ''),
                'aria-pressed': picked,
                onClick: () => setGithubSelected((current) => (
                  current.includes(item.fullName) ? current.filter((name) => name !== item.fullName) : [...current, item.fullName]
                )),
              },
              h('span', { className: 'dsh-inkboard-shelf-cover' },
                h('span', { className: 'dsh-inkboard-shelf-letter' }, item.fullName.slice(0, 1).toUpperCase()),
                picked ? h('span', { className: 'dsh-inkboard-shelf-check' }, '✓') : null,
                pulled ? h('span', { className: 'dsh-inkboard-shelf-badge' }, t('sourcesPulledBadge')) : null),
              h('span', { className: 'dsh-inkboard-shelf-title' }, item.fullName),
              h('span', { className: 'dsh-inkboard-shelf-meta' }, [
                item.description,
                whenOf(item.pulledAt) === '' ? '' : t('sourcesPulledAt').replace('{when}', whenOf(item.pulledAt)),
              ].filter((part) => part !== '').join(' · ')))
            }))
      const githubBlock = h('div', { className: 'dsh-inkboard-source-stage' },
        githubError === '' ? null : h('div', { className: 'dsh-inkboard-source-error' }, githubError),
        githubConnected && !githubSetup
          ? null
          : h('div', { className: 'dsh-inkboard-source-setup' },
            h('div', { className: 'dsh-inkboard-source-block' },
              h('div', { className: 'dsh-inkboard-source-hint' }, t('sourcesGithubHint')),
              h('div', { className: 'dsh-inkboard-source-row' },
                h('input', {
                  className: 'dsh-inkboard-input',
                  placeholder: t('sourcesGithubToken'),
                  value: githubTokenDraft,
                  onChange: (event) => setGithubTokenDraft(event.target.value),
                  onKeyDown: (event) => {
                    if (event.key !== 'Enter') return
                    event.preventDefault()
                    void saveGithub()
                  },
                }),
                h('button', {
                  type: 'button', className: 'dsh-inkboard-btn is-primary',
                  disabled: githubBusy === 'save',
                  onClick: () => void saveGithub(),
                }, githubBusy === 'save' ? t('saveSaving') : t('sourcesSaveKey'))),
              h('div', { className: 'dsh-inkboard-source-row' },
                h('a', {
                  className: 'dsh-inkboard-source-link',
                  href: 'https://github.com/settings/tokens',
                  target: '_blank',
                  rel: 'noreferrer',
                }, t('sourcesGithubOpen'))))),
        githubConnected
          ? h('div', { className: 'dsh-inkboard-source-block is-shelf' },
            h('div', { className: 'dsh-inkboard-shelf-toolbar' },
              h('input', {
                className: 'dsh-inkboard-input',
                placeholder: t('sourcesSearchBooks'),
                value: wereadQuery,
                onChange: (event) => setWereadQuery(event.target.value),
              }),
              h('button', {
                type: 'button', className: 'dsh-inkboard-btn',
                disabled: githubBusy !== '',
                onClick: () => void loadGithub(),
              }, githubBusy === 'notes' ? t('sourcesBooksLoading') : t('sourcesGithubLoad'))),
            h('div', { className: 'dsh-inkboard-shelf-filters' },
              h('button', {
                type: 'button',
                className: 'dsh-inkboard-filter-chip' + (githubTab === 'new' ? ' is-on' : ''),
                onClick: () => setGithubTab('new'),
              }, `${t('sourcesShelfNew')} ${freshRepos.length}`),
              h('button', {
                type: 'button',
                className: 'dsh-inkboard-filter-chip' + (githubTab === 'done' ? ' is-on' : ''),
                onClick: () => setGithubTab('done'),
              }, `${t('sourcesShelfDone')} ${doneRepos.length}`),
              h('button', {
                type: 'button',
                className: 'dsh-inkboard-filter-chip' + (githubTab === 'all' ? ' is-on' : ''),
                onClick: () => setGithubTab('all'),
              }, t('sourcesShelfAll'))),
            githubList)
          : null)
      const sourceMark = (id, size) => {
        if (id === 'weread') return h(LogoWeread, { size })
        if (id === 'getnote') return h(LogoGetnote, { size })
        if (id === 'github') return h(LogoGithub, { size })
        if (id === 'obsidian') return h(LogoObsidian, { size })
        return null
      }
      const sourceTile = (id, title, mark, status, onClick) => h('button', {
        key: id,
        type: 'button',
        className: 'dsh-inkboard-source-tile',
        onClick,
      },
      h('span', { className: 'dsh-inkboard-source-mark is-' + id + (typeof mark === 'string' ? '' : ' is-logo') }, mark),
      h('span', { className: 'dsh-inkboard-source-tile-name' }, title),
      h('span', { className: 'dsh-inkboard-source-tile-status' }, status))

      const sourceLauncher = h('div', { className: 'dsh-inkboard-source-launcher' },
        sourceTile('weread', t('sourcesWeread'), sourceMark('weread', 56),
          wereadConnected ? wereadStatusHint : t('sourcesWereadOff'), openWeread),
        sourceTile('getnote', t('sourcesGetnote'), sourceMark('getnote', 56),
          getnoteConnected ? getnoteStatusHint : t('sourcesWereadOff'), openGetnote),
        sourceTile('github', t('sourcesGithub'), sourceMark('github', 56),
          githubConnected ? githubStatusHint : t('sourcesWereadOff'), openGithub),
        sourceTile('obsidian', t('sourcesObsidian'), sourceMark('obsidian', 56), t('sourcesExport'), () => setSourcesExpanded('obsidian')),
        sourceTile('files', t('sourcesFiles'), '文', '.md', () => setSourcesExpanded('files')),
        sourceTile('mcp', t('sourcesMcpShort'), 'AI', 'MCP', () => setSourcesExpanded('mcp')))

      const sourceDetail = sourcesExpanded === 'weread'
        ? h('div', { className: 'dsh-inkboard-source-stage' },
          wereadError === '' ? null : h('div', { className: 'dsh-inkboard-source-error' }, wereadError),
          wereadConnected && !setupOpen ? null : setupBlock,
          wereadBooksBlock)
        : sourcesExpanded === 'getnote'
          ? getnoteBlock
          : sourcesExpanded === 'github'
            ? githubBlock
          : sourcesExpanded === 'obsidian'
          ? h('div', { className: 'dsh-inkboard-source-stage is-plain' },
            h('div', { className: 'dsh-inkboard-source-hint' }, t('sourcesObsidianHint')),
            h('div', { className: 'dsh-inkboard-source-row' },
              h('button', {
                type: 'button', className: 'dsh-inkboard-btn is-primary',
                onClick: () => {
                  setSourcesOpen(false)
                  setExportAnchor({ left: Math.max(8, window.innerWidth / 2 - 134), top: 120 })
                  setExportOpen(true)
                },
              }, t('exportBoard'))))
          : sourcesExpanded === 'files'
            ? h('div', { className: 'dsh-inkboard-source-stage is-plain' },
              h('div', { className: 'dsh-inkboard-source-hint' }, t('sourcesFilesHint')))
            : sourcesExpanded === 'mcp'
              ? h('div', { className: 'dsh-inkboard-source-stage is-plain' },
                h('div', { className: 'dsh-inkboard-source-hint' }, t('sourcesMcpHint')),
                h('div', { className: 'dsh-inkboard-code' },
                  h('code', null, 'inkboard mcp'),
                  h('button', {
                    type: 'button', className: 'dsh-inkboard-icon-btn',
                    title: t('sourcesCopy'), 'aria-label': t('sourcesCopy'),
                    onClick: () => void copyText('inkboard mcp', 'mcp'),
                  }, h(IconCopy, { size: 13 }))),
                h('div', { className: 'dsh-inkboard-source-hint' },
                  copiedHint === 'mcp' ? t('sourcesCopied') : t('sourcesMcpHint')))
              : sourceLauncher

      const tagById = new Map(allTags().map((tag) => [tag.id, tag]))
      const tagMatches = tagFilter === '' || doc === null
        ? []
        : doc.boards.flatMap((item) => item.cards
          .filter((card) => card.kind !== 'shape' && (card.tags || []).includes(tagFilter))
          .map((card) => ({ card, board: item })))
      const openTaggedCard = (entry) => {
        if (doc !== null && entry.board.id !== doc.activeBoardId) openBoard(entry.board.id)
        setSelectedCardId(entry.card.id)
        setDetailsOpen(false)
        setTagsOpen(false)
        setLibraryOpen(false)
        setTagMark(tagFilter)
        window.setTimeout(() => setTagMark((current) => (current === tagFilter ? '' : current)), 3000)
      }
      const submitTag = (cardId, groupId = '') => {
        const created = createTag(tagDraft, groupId)
        if (created !== null) toggleCardTag(cardId, created.id)
        setTagDraft('')
      }
      const tagPickerView = tagPicker === null
        ? null
        : h('div', {
          className: 'dsh-inkboard-tag-picker-backdrop',
          onPointerDown: () => setTagPicker(null),
        },
        h('div', {
          className: 'dsh-inkboard-tag-picker',
          style: { left: Math.max(8, Math.min(tagPicker.x, window.innerWidth - 248)), top: Math.min(tagPicker.y, window.innerHeight - 280) },
          onPointerDown: (event) => event.stopPropagation(),
        },
        h('input', {
          className: 'dsh-inkboard-input',
          value: tagDraft,
          placeholder: t('tagName'),
          autoFocus: true,
          onChange: (event) => setTagDraft(event.target.value),
          onKeyDown: (event) => {
            if (event.key === 'Enter') submitTag(tagPicker.cardId)
            if (event.key === 'Escape') setTagPicker(null)
          },
        }),
        h('div', { className: 'dsh-inkboard-tag-picker-list' },
          allTags().length === 0
            ? h('div', { className: 'dsh-inkboard-tag-empty' }, t('tagEmpty'))
            : allTags()
              .filter((tag) => tagDraft.trim() === '' || tag.name.toLocaleLowerCase().includes(tagDraft.trim().toLocaleLowerCase()))
              .map((tag) => {
                const card = board === null ? undefined : board.cards.find((item) => item.id === tagPicker.cardId)
                const on = card !== undefined && (card.tags || []).includes(tag.id)
                return h('button', {
                  key: tag.id,
                  type: 'button',
                  className: 'dsh-inkboard-tag-option' + (on ? ' is-on' : ''),
                  onClick: () => { toggleCardTag(tagPicker.cardId, tag.id); setTagPicker(null) },
                }, h('span', null, '# ' + tag.name), h('span', { className: 'dsh-inkboard-tag-check' }, on ? '✓' : ''))
              })),
        h('div', { className: 'dsh-inkboard-tag-picker-actions' },
          h('button', {
            type: 'button',
            className: 'dsh-inkboard-btn',
            disabled: tagDraft.trim() === '',
            onClick: () => submitTag(tagPicker.cardId),
          }, t('tagNew')),
          h('button', {
            type: 'button',
            className: 'dsh-inkboard-btn',
            onClick: () => { setTagPicker(null); setTagsOpen(true) },
          }, t('tagManage')))))
      const libraryCards = doc === null
        ? []
        : doc.boards.flatMap((item) => item.cards
          .filter((card) => card.kind !== 'shape')
          .map((card) => ({ card, board: item })))
          .filter((entry) => {
            const query = libraryQuery.trim().toLocaleLowerCase()
            if (query === '') return true
            const box = entry.card.kind === 'board' ? doc.boards.find((item) => item.id === entry.card.boardId) : null
            const title = box === null || box === undefined ? entry.card.title : (box.title || entry.card.title)
            const text = `${title}\n${entry.card.body}\n${entry.board.title}`.toLocaleLowerCase()
            return text.includes(query)
          })
      const libraryNotes = libraryCards.filter((entry) => entry.card.kind !== 'board')
      const libraryBoxes = libraryCards.filter((entry) => entry.card.kind === 'board')
      const libraryShown = libraryTab === 'box' ? libraryBoxes : libraryNotes
      const libraryDialog = !libraryOpen
        ? null
        : h('div', {
          className: 'dsh-inkboard-import-overlay',
          onPointerDown: (event) => { if (event.target === event.currentTarget) setLibraryOpen(false) },
        },
        h('div', { className: 'dsh-inkboard-library', onPointerDown: (event) => event.stopPropagation() },
          h('div', { className: 'dsh-inkboard-tags-head' },
            h('strong', null, t('library')),
            h('div', { className: 'dsh-inkboard-library-tabs' },
              h('button', {
                type: 'button',
                className: 'dsh-inkboard-btn' + (libraryTab === 'card' ? ' is-active' : ''),
                onClick: () => setLibraryTab('card'),
              }, t('libraryCards') + ' ' + libraryNotes.length),
              h('button', {
                type: 'button',
                className: 'dsh-inkboard-btn' + (libraryTab === 'box' ? ' is-active' : ''),
                onClick: () => setLibraryTab('box'),
              }, t('libraryBoxes') + ' ' + libraryBoxes.length)),
            h('input', {
              className: 'dsh-inkboard-input is-library-search',
              value: libraryQuery,
              placeholder: t('librarySearch'),
              onChange: (event) => setLibraryQuery(event.target.value),
            }),
            h('button', { type: 'button', className: 'dsh-inkboard-btn', onClick: () => setLibraryOpen(false) }, t('close'))),
          libraryShown.length === 0
            ? h('div', { className: 'dsh-inkboard-tag-empty' }, t('libraryEmpty'))
            : h('div', { className: 'dsh-inkboard-library-grid' },
              libraryShown.map((entry) => {
                const box = entry.card.kind === 'board' ? doc.boards.find((item) => item.id === entry.card.boardId) : null
                const title = box === null || box === undefined ? (entry.card.title || t('untitled')) : (box.title || entry.card.title || t('untitled'))
                const inside = box === null || box === undefined ? 0 : box.cards.filter((card) => card.kind !== 'shape').length
                const tags = (entry.card.tags || []).map((id) => tagById.get(id)).filter(Boolean)
                return h('article', {
                  key: entry.card.id,
                  className: 'dsh-inkboard-library-card' + (entry.card.kind === 'board' ? ' is-box' : ''),
                  'data-color': entry.card.color,
                },
                h('button', {
                  type: 'button',
                  className: 'dsh-inkboard-library-open',
                  title: t('openDetails'),
                  'aria-label': t('openDetails'),
                  onClick: () => openTaggedCard(entry),
                }, h(IconPanel, { size: 13 })),
                h('button', {
                  type: 'button',
                  className: 'dsh-inkboard-library-body',
                  onClick: () => openTaggedCard(entry),
                },
                h('strong', null, title),
                h('div', { className: 'dsh-inkboard-library-copy' }, entry.card.kind === 'board'
                  ? (inside + ' ' + t('libraryCards'))
                  : renderMentionedText(entry.card, entry.card.body || '')),
                tags.length === 0
                  ? null
                  : h('div', { className: 'dsh-inkboard-card-tags' }, tags.slice(0, 3).map((tag) => h('span', { key: tag.id, className: 'dsh-inkboard-tag' }, '# ' + tag.name))),
                h('span', null, entry.board.title)))
              }))))
      const tagsDialog = !tagsOpen
        ? null
        : h('div', {
          className: 'dsh-inkboard-import-overlay',
          onPointerDown: (event) => { if (event.target === event.currentTarget) setTagsOpen(false) },
        },
        h('div', { className: 'dsh-inkboard-tags-panel', onPointerDown: (event) => event.stopPropagation() },
          h('div', { className: 'dsh-inkboard-tags-head' },
            h('strong', null, t('tags')),
            h('button', { type: 'button', className: 'dsh-inkboard-btn', onClick: () => setTagsOpen(false) }, t('close'))),
          h('div', { className: 'dsh-inkboard-tags-layout' },
            h('div', { className: 'dsh-inkboard-tags-side' },
              h('button', {
                type: 'button',
                className: 'dsh-inkboard-tag-row' + (tagFilter === '' ? ' is-on' : ''),
                onClick: () => setTagFilter(''),
              }, t('tagFilterAll')),
              (doc === null ? [] : doc.tagGroups || []).map((group) => h('div', { key: group.id || 'loose', className: 'dsh-inkboard-tag-group' },
                group.id === ''
                  ? null
                  : h('div', { className: 'dsh-inkboard-tag-group-name' },
                    group.name,
                    h('button', {
                      type: 'button',
                      className: 'dsh-inkboard-tag-mini',
                      title: t('tagDeleteGroup'),
                      onClick: () => deleteTagGroup(group.id),
                    }, '×')),
                (group.tags || []).length === 0
                  ? h('div', { className: 'dsh-inkboard-tag-empty' }, t('tagGroupEmpty'))
                  : group.tags.map((tag) => h('button', {
                    key: tag.id,
                    type: 'button',
                    className: 'dsh-inkboard-tag-row' + (tagFilter === tag.id ? ' is-on' : ''),
                    onClick: () => setTagFilter(tag.id),
                  }, h('span', null, '# ' + tag.name), h('span', null, String((doc.boards || []).reduce((sum, item) => sum + item.cards.filter((card) => (card.tags || []).includes(tag.id)).length, 0))))),
              )),
              h('form', {
                className: 'dsh-inkboard-tag-create',
                onSubmit: (event) => {
                  event.preventDefault()
                  const data = new FormData(event.currentTarget)
                  createTag(data.get('name'))
                  event.currentTarget.reset()
                },
              },
              h('input', { name: 'name', className: 'dsh-inkboard-input', placeholder: t('tagNew'), maxLength: 40 }),
              h('button', { type: 'submit', className: 'dsh-inkboard-btn' }, '+')),
              h('form', {
                className: 'dsh-inkboard-tag-create',
                onSubmit: (event) => {
                  event.preventDefault()
                  const data = new FormData(event.currentTarget)
                  createTagGroup(data.get('name'))
                  event.currentTarget.reset()
                },
              },
              h('input', { name: 'name', className: 'dsh-inkboard-input', placeholder: t('tagNewGroup'), maxLength: 40 }),
              h('button', { type: 'submit', className: 'dsh-inkboard-btn' }, '+'))),
            h('div', { className: 'dsh-inkboard-tags-main' },
              h('div', { className: 'dsh-inkboard-tags-main-head' },
                h('strong', null, tagFilter === '' ? t('tagFilterAll') : '# ' + ((tagById.get(tagFilter) || {}).name || '')),
                h('span', null, String(tagFilter === '' ? (doc === null ? 0 : doc.boards.reduce((sum, item) => sum + item.cards.filter((card) => card.kind !== 'shape').length, 0)) : tagMatches.length) + ' ' + t('tagCards'))),
              tagFilter !== '' && tagMatches.length === 0
                ? h('div', { className: 'dsh-inkboard-tag-empty' }, t('tagNone'))
                : h('div', { className: 'dsh-inkboard-tag-table' },
                  h('div', { className: 'dsh-inkboard-tag-table-head' },
                    h('span', null, t('tagNameCol')),
                    h('span', null, t('tagBoardCol'))),
                  (tagFilter === '' && doc !== null
                    ? doc.boards.flatMap((item) => item.cards.filter((card) => card.kind !== 'shape').map((card) => ({ card, board: item })))
                    : tagMatches).map((entry) => h('button', {
                    key: entry.card.id,
                    type: 'button',
                    className: 'dsh-inkboard-tag-card',
                    onClick: () => openTaggedCard(entry),
                  },
                  h('strong', null, entry.card.title || entry.card.body.split('\n')[0] || t('untitled')),
                  h('span', null, entry.board.title)))),
              tagFilter === ''
                ? null
                : h('div', { className: 'dsh-inkboard-tag-main-actions' },
                  h('button', {
                    type: 'button',
                    className: 'dsh-inkboard-btn',
                    onClick: () => {
                      const tag = tagById.get(tagFilter)
                      const next = window.prompt(t('tagRename'), tag === undefined ? '' : tag.name)
                      if (next !== null) renameTag(tagFilter, next)
                    },
                  }, t('tagRename')),
                  h('button', {
                    type: 'button',
                    className: 'dsh-inkboard-btn is-danger',
                    onClick: () => { if (window.confirm(t('tagDeleteConfirm'))) deleteTag(tagFilter) },
                  }, t('tagDelete')))))))
      const sourcesDialog = !sourcesOpen
        ? null
        : h('div', {
          className: 'dsh-inkboard-import-overlay',
          onPointerDown: (event) => {
            if (event.target === event.currentTarget) setSourcesOpen(false)
          },
        },
        h('div', {
          className: 'dsh-inkboard-import-dialog is-sources' + (sourcesExpanded === '' ? '' : ' is-wide'),
          onPointerDown: (event) => event.stopPropagation(),
        },
        h('div', { className: 'dsh-inkboard-import-head' },
          h('div', { className: 'dsh-inkboard-source-nav' },
            sourcesExpanded === ''
              ? h('span', null)
              : h('button', {
                type: 'button',
                className: 'dsh-inkboard-source-back',
                onClick: () => setSourcesExpanded(''),
              }, h(IconBack, { size: 14 }), t('sourcesBack')),
            h('div', { className: 'dsh-inkboard-import-head-copy' },
              h('div', { className: 'dsh-inkboard-import-title' },
                sourceMark(sourcesExpanded, 28),
                sourcesExpanded === 'weread' ? t('sourcesWeread')
                  : sourcesExpanded === 'getnote' ? t('sourcesGetnote')
                    : sourcesExpanded === 'github' ? t('sourcesGithub')
                    : sourcesExpanded === 'obsidian' ? t('sourcesObsidian')
                    : sourcesExpanded === 'files' ? t('sourcesFiles')
                      : sourcesExpanded === 'mcp' ? t('sourcesMcp')
                        : t('sourcesTitle')),
              sourcesExpanded === ''
                ? h('div', { className: 'dsh-inkboard-import-hint' }, t('sourcesHint'))
                : null),
            h('button', {
              type: 'button', className: 'dsh-inkboard-icon-btn', title: t('close'),
              onClick: () => setSourcesOpen(false),
            }, h(IconClose, { size: 14 }))),
          sourcesExpanded === 'weread'
            ? h('div', { className: 'dsh-inkboard-source-statusline' },
              h('span', null, wereadConnected ? wereadStatusHint : t('sourcesWereadOff')),
              h('span', { className: 'dsh-inkboard-source-actions' },
                wereadConnected
                  ? h('button', {
                    type: 'button', className: 'dsh-inkboard-btn',
                    onClick: () => setWereadSetupOpen(!setupOpen),
                  }, setupOpen ? t('sourcesSetupHide') : t('sourcesSetup'))
                  : null,
                wereadConnected
                  ? h('button', {
                    type: 'button', className: 'dsh-inkboard-btn',
                    disabled: wereadBusy !== '',
                    onClick: () => void clearWereadKey(),
                  }, t('sourcesClearKey'))
                  : null))
            : sourcesExpanded === 'getnote'
              ? h('div', { className: 'dsh-inkboard-source-statusline' },
                h('span', null, getnoteConnected ? getnoteStatusHint : t('sourcesWereadOff')),
                h('span', { className: 'dsh-inkboard-source-actions' },
                  getnoteConnected
                    ? h('button', {
                      type: 'button', className: 'dsh-inkboard-btn',
                      onClick: () => setGetnoteSetupOpen(!getnoteSetup),
                    }, getnoteSetup ? t('sourcesSetupHide') : t('sourcesSetup'))
                    : null,
                  getnoteConnected
                    ? h('button', {
                      type: 'button', className: 'dsh-inkboard-btn',
                      disabled: getnoteBusy !== '',
                      onClick: () => void clearGetnote(),
                    }, t('sourcesClearKey'))
                    : null))
              : sourcesExpanded === 'github'
                ? h('div', { className: 'dsh-inkboard-source-statusline' },
                  h('span', null, githubConnected ? githubStatusHint : t('sourcesWereadOff')),
                  githubConnected
                    ? h('button', {
                      type: 'button', className: 'dsh-inkboard-btn',
                      onClick: () => setGithubSetupOpen(!githubSetup),
                    }, githubSetup ? t('sourcesSetupHide') : t('sourcesSetup'))
                    : null,
                  githubConnected
                    ? h('button', {
                      type: 'button', className: 'dsh-inkboard-btn',
                      disabled: githubBusy !== '',
                      onClick: () => void clearGithub(),
                    }, t('sourcesClearKey'))
                    : null)
                : null),
        h('div', { className: 'dsh-inkboard-import-body is-sources' }, sourceDetail),
        sourcesExpanded !== 'weread' && sourcesExpanded !== 'getnote' && sourcesExpanded !== 'github'
          ? null
          : h('div', { className: 'dsh-inkboard-import-foot' },
          h('span', { className: 'dsh-inkboard-import-count' },
            sourcesExpanded === 'weread' && wereadConnected && selectedBooks.length > 0
              ? ((wereadBoxId ?? '') === ''
                ? t('sourcesPreview').replace('{n}', String(selectedBooks.length))
                : t('sourcesPreviewInto').replace('{name}', boxName(wereadBoxId)))
              : sourcesExpanded === 'weread' ? t('sourcesPreviewEmpty')
                : sourcesExpanded === 'getnote' && getnoteOpen !== null && getnoteNotePick.length > 0
                  ? ((getnoteBoxId ?? '') === ''
                    ? t('sourcesPreview').replace('{n}', '1')
                    : t('sourcesPreviewInto').replace('{name}', boxName(getnoteBoxId)))
                  : sourcesExpanded === 'getnote'
                    ? t('sourcesGetnotePick')
                    : sourcesExpanded === 'github' && githubSelected.length > 0
                      ? t('sourcesGithubSync').replace('{n}', String(githubSelected.length))
                      : ''),
          h('div', { className: 'dsh-inkboard-import-actions' },
            (sourcesExpanded === 'weread' && wereadConnected) || (sourcesExpanded === 'getnote' && getnoteConnected && getnoteOpen !== null)
              ? h('label', { className: 'dsh-inkboard-note-box' },
                h('span', null, t('sourcesWereadBox')),
                h('select', {
                  className: 'dsh-inkboard-select',
                  value: sourcesExpanded === 'weread' ? (wereadBoxId ?? '') : (getnoteBoxId ?? ''),
                  onChange: (event) => (sourcesExpanded === 'weread' ? setWereadBoxId : setGetnoteBoxId)(event.target.value),
                },
                h('option', { value: '' }, t('sourcesWereadNewBox')),
                ...(doc?.boards ?? [])
                  .filter((item) => item.parentId === doc.rootId)
                  .map((item) => h('option', { key: item.id, value: item.id }, item.title))))
              : null,
            sourcesExpanded === 'weread' && wereadConnected
              ? h('button', {
                type: 'button', className: 'dsh-inkboard-btn is-primary',
                disabled: wereadBusy === 'pull' || selectedBooks.length === 0,
                onClick: () => { void pullWeread() },
              }, wereadBusy === 'pull' ? t('sourcesPullBusy') : t('sourcesSync').replace('{n}', String(selectedBooks.length)))
              : sourcesExpanded === 'getnote' && getnoteConnected && getnoteOpen !== null
                ? h('button', {
                  type: 'button', className: 'dsh-inkboard-btn is-primary',
                  disabled: getnoteBusy === 'pull' || getnoteNotePick.length === 0,
                  onClick: () => { void pullGetnote() },
                }, getnoteBusy === 'pull'
                  ? t('sourcesPullBusy')
                  : t('sourcesGetnoteSyncNotes').replace('{n}', String(getnoteNotePick.length)))
                : sourcesExpanded === 'github' && githubConnected
                  ? h('button', {
                    type: 'button', className: 'dsh-inkboard-btn is-primary',
                    disabled: githubBusy === 'pull' || githubSelected.length === 0,
                    onClick: () => { void pullGithub() },
                  }, githubBusy === 'pull' ? t('sourcesPullBusy') : t('sourcesGithubSync').replace('{n}', String(githubSelected.length)))
                  : null))))

      const exportMenuView = !exportOpen
        ? null
        : h('div', {
          className: 'dsh-inkboard-export-layer',
          onPointerDown: (event) => {
            event.stopPropagation()
            setExportOpen(false)
          },
        },
        h('div', {
          className: 'dsh-inkboard-export-pop',
          style: exportAnchor === null ? undefined : { left: exportAnchor.left, top: exportAnchor.top },
          onPointerDown: (event) => event.stopPropagation(),
        },
        h('div', { className: 'dsh-inkboard-export-head' }, t('exportTitle')),
        h('label', { className: 'dsh-inkboard-export-toggle' },
          h('input', {
            type: 'checkbox',
            checked: exportImages,
            onChange: (event) => setExportImages(event.target.checked),
          }),
          h('span', { className: 'dsh-inkboard-export-toggle-copy' },
            h('strong', null, t('exportImages')),
            h('span', null, t('exportImagesHint')))),
        h('button', {
          type: 'button',
          className: 'dsh-inkboard-export-item',
          disabled: exportBusy !== '',
          onClick: () => runExport('md'),
        },
        h(IconNote, { size: 15 }),
        h('span', { className: 'dsh-inkboard-export-copy' },
          h('strong', null, exportBusy === 'md' ? t('saveSaving') : t('exportSingle')),
          h('span', null, exportImages ? t('exportSingleImagesHint') : t('exportSingleHint')))),
        h('button', {
          type: 'button',
          className: 'dsh-inkboard-export-item',
          disabled: exportBusy !== '',
          onClick: () => runExport('zip'),
        },
        h(IconBoard, { size: 15 }),
        h('span', { className: 'dsh-inkboard-export-copy' },
          h('strong', null, exportBusy === 'zip' ? t('saveSaving') : t('exportSplit')),
          h('span', null, t('exportSplitHint')))),
        h('div', { className: 'dsh-inkboard-export-sep' }),
        h('div', { className: 'dsh-inkboard-export-head' }, t('obsidianTitle')),
        obsidianVaults === null
          ? h('div', { className: 'dsh-inkboard-export-hint' }, '…')
          : obsidianVaults.length === 0
            ? h('div', { className: 'dsh-inkboard-export-hint' }, t('obsidianNone'))
            : h('div', { className: 'dsh-inkboard-obsidian' },
              obsidianVaults.length > 1
                ? h('select', {
                  className: 'dsh-inkboard-obsidian-select',
                  value: obsidianVault,
                  onChange: (event) => setObsidianVault(event.target.value),
                }, obsidianVaults.map((vault) => h('option', { key: vault.path, value: vault.path }, vault.name)))
                : h('div', { className: 'dsh-inkboard-obsidian-vault' }, obsidianVaults[0].name),
              h('div', { className: 'dsh-inkboard-obsidian-row' },
                h('label', { className: 'dsh-inkboard-obsidian-folder' },
                  h('span', null, t('obsidianFolder')),
                  h('input', {
                    type: 'text',
                    value: obsidianFolder,
                    onChange: (event) => setObsidianFolder(event.target.value),
                  })),
                h('button', {
                  type: 'button',
                  className: 'dsh-inkboard-btn is-primary',
                  disabled: obsidianBusy,
                  onClick: sendToObsidian,
                }, obsidianBusy ? t('saveSaving') : t('obsidianSend')))),
        exportError
          ? h('div', { className: 'dsh-inkboard-export-error' }, t('exportFailed'))
          : null))

      const body = h('div', { className: 'dsh-inkboard-body' }, questionTree, canvas, ontologyView, presentOn ? presentDock : tidyOn ? tidyDock : drawOn ? drawDock : strokeDock, presentOn ? null : (selectedGroup !== null ? groupInspector : selectedFigure === null ? inspector : figureInspector), changelogDrawer)

      pasteTargetRef.current = selectedCard !== null && selectedCard.kind === 'note' ? selectedCard.id : ''
      pasteKindRef.current = selectedCard === null ? '' : selectedCard.kind
      const searchDialog = !searchOpen
        ? null
        : h('div', {
          className: 'dsh-inkboard-import-overlay',
          onPointerDown: (event) => { if (event.target === event.currentTarget) setSearchOpen(false) },
        },
        h('div', {
          className: 'dsh-inkboard-import-dialog is-search',
          onPointerDown: (event) => event.stopPropagation(),
        },
        h('div', { className: 'dsh-inkboard-import-head' },
          h(IconSearch, { size: 16 }),
          h('input', {
            ref: searchInputRef,
            className: 'dsh-inkboard-input',
            placeholder: t('searchPlaceholder'),
            value: searchQuery,
            autoFocus: true,
            'aria-label': t('search'),
            onChange: (event) => setSearchQuery(event.target.value),
            onKeyDown: (event) => { if (event.key === 'Escape') setSearchOpen(false) },
          })),
        h('div', { className: 'dsh-inkboard-search-list' },
          searchQuery.trim() === ''
            ? null
            : searchHits.length === 0
              ? h('div', { className: 'dsh-inkboard-search-empty' }, t('searchEmpty'))
              : searchHits.map((hit) => h('div', {
                key: hit.card.id,
                className: 'dsh-inkboard-search-hit',
              },
              h('input', {
                type: 'checkbox',
                checked: searchPick.includes(hit.card.id),
                'aria-label': hit.card.title || t('untitled'),
                onChange: () => setSearchPick((current) => current.includes(hit.card.id)
                  ? current.filter((id) => id !== hit.card.id)
                  : [...current, hit.card.id].slice(0, 40)),
              }),
              h('button', {
                type: 'button',
                className: 'dsh-inkboard-search-open',
                onClick: () => openMention(hit.card.id),
              },
              h('span', { className: 'dsh-inkboard-search-title' }, hit.card.title || t('untitled')),
              h('span', { className: 'dsh-inkboard-search-snippet' }, hit.snippet),
              h('span', { className: 'dsh-inkboard-search-path' }, hit.board.title || t('untitled')))))),
        h('div', { className: 'dsh-inkboard-import-foot' },
          h('span', { className: 'dsh-inkboard-import-count' }, searchPick.length === 0 ? '' : t('searchPicked').replace('{n}', String(searchPick.length))),
          h('div', { className: 'dsh-inkboard-import-actions' },
            h('button', {
              type: 'button',
              className: 'dsh-inkboard-btn is-primary',
              disabled: searchPick.length === 0,
              onClick: gatherSearch,
            }, t('searchIntoBox'))))))
      return h('div', {
        ref: rootRef,
        tabIndex: -1,
        className: 'dsh-inkboard-root' + (selectedCard === null ? '' : ' has-detail'),
        onDragOver: (event) => {
          const types = event.dataTransfer === null ? [] : [...event.dataTransfer.types]
          if (!types.includes('Files')) return
          event.preventDefault()
        },
        onDrop: (event) => {
          const files = event.dataTransfer === null ? [] : [...event.dataTransfer.files]
          if (files.length === 0) return
          event.preventDefault()
          void intakeFiles(files)
        },
        onPaste: (event) => {
          const clipboard = event.clipboardData
          if (clipboard === null || !clipboardLooksLikeImage(clipboard)) return
          const active = document.activeElement
          const typing = active !== null && active !== event.currentTarget
            && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable === true)
          if (typing) return
          if (selectedCard !== null && selectedCard.kind !== 'note') return
          event.preventDefault()
          void takeClipboardImage(selectedCard === null ? '' : selectedCard.id, clipboard, false)
        },
      }, topbar, toolbar, body, reuseDialog, decomposeDialog, importDialog, sourcesDialog, tagsDialog, libraryDialog, tagPickerView, exportMenuView, searchDialog, noticeView)
    }

    const CSS = `
.dsh-inkboard-root {
  outline: none;
  --ib-canvas-bg: #f7f6f2;
  --ib-canvas-dot: rgba(92, 84, 70, .14);
  --ib-box-bg: #e8e7e3;
  position: relative;
  display: flex;
  flex-direction: column;
  container-type: inline-size;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  background: var(--ib-canvas-bg);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
}
body[data-ds-dark-theme] .dsh-inkboard-root {
  --ib-canvas-bg: #1f1f1d;
  --ib-canvas-dot: rgba(255, 255, 255, .10);
  --ib-box-bg: #2b2b28;
}
.dsh-inkboard-top {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px 7px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  flex: none;
}
.dsh-inkboard-title-wrap {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: 1 1 auto;
  min-width: 0;
}
.dsh-inkboard-title-icon {
  display: inline-flex;
  flex: none;
  margin-left: 2px;
  color: var(--dsw-alias-brand-primary);
  opacity: .9;
}
.dsh-inkboard-title-ancestors {
  display: flex;
  align-items: center;
  gap: 1px;
  min-width: 0;
  flex: 0 1 auto;
  overflow: hidden;
}
.dsh-inkboard-crumb-item {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  flex: 0 1 auto;
}
.dsh-inkboard-crumb {
  display: inline-flex;
  align-items: center;
  max-width: 150px;
  height: 24px;
  padding: 0 6px;
  overflow: hidden;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
.dsh-inkboard-crumb[data-depth="0"] {
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
  opacity: .9;
}
.dsh-inkboard-crumb[data-depth="1"] {
  color: var(--dsw-alias-label-secondary);
  font-weight: 500;
}
.dsh-inkboard-crumb[data-depth="2"] {
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  font-weight: 500;
  opacity: .84;
}
.dsh-inkboard-crumb:hover {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  opacity: 1;
}
.dsh-inkboard-crumb-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-inkboard-crumb-sep {
  flex: none;
  margin: 0 1px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  opacity: .42;
}
.dsh-inkboard-title-input {
  flex: 1 1 auto;
  min-width: 0;
  height: 30px;
  padding: 0 4px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 15px;
  font-weight: 650;
  outline: none;
}
.dsh-inkboard-title-input:hover {
  border-color: transparent;
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-inkboard-title-input:focus {
  border-color: transparent;
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l1);
}
.dsh-inkboard-toolbar-sep {
  flex: none;
  width: 1px;
  height: 18px;
  margin: 0 2px;
  background: var(--dsw-alias-border-l1);
}
.dsh-inkboard-select {
  flex: 0 1 104px;
  min-width: 58px;
  max-width: 104px;
  height: 26px;
  padding: 0 4px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 7px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11.5px;
  outline: none;
}
.dsh-inkboard-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  flex: none;
  height: 26px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 7px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  white-space: nowrap;
}
.dsh-inkboard-btn:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-inkboard-btn.is-icon { width: 26px; padding: 0; }
.dsh-inkboard-btn.is-primary {
  border-color: transparent;
  background: var(--dsw-alias-brand-primary);
  color: #fff;
}
.dsh-inkboard-btn.is-primary:hover { filter: brightness(1.06); }
.dsh-inkboard-btn.is-active {
  border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
}
.dsh-inkboard-btn.is-danger { color: var(--dsw-alias-state-error-primary); }
.dsh-inkboard-btn.is-danger:hover { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
.dsh-inkboard-btn.is-danger-ghost { color: var(--dsw-alias-state-idle-primary); opacity: .55; }
.dsh-inkboard-top:hover .dsh-inkboard-btn.is-danger-ghost,
.dsh-inkboard-btn.is-danger-ghost:focus-visible { opacity: 1; }
.dsh-inkboard-btn.is-danger-ghost:hover { color: var(--dsw-alias-state-error-primary); }
.dsh-inkboard-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.dsh-inkboard-icon-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dsh-inkboard-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  flex: none;
  overflow: visible;
  position: relative;
  z-index: 8;
}
.dsh-inkboard-btn.is-present {
  flex: none;
  background: #fde68a;
  color: #5c4308;
}
.dsh-inkboard-btn.is-present:hover,
.dsh-inkboard-btn.is-present.is-active {
  background: #f5d76e;
  color: #3f2e06;
}
.dsh-inkboard-present-label { margin-left: 2px; }
.dsh-inkboard-btn.is-handoff {
  flex: none;
  background: #e8eefc;
  color: #1d4ed8;
}
.dsh-inkboard-btn.is-handoff:hover { background: #dbe6fb; color: #1e3a8a; }
.dsh-inkboard-spacer { flex: 1 1 auto; min-width: 2px; }
.dsh-inkboard-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  white-space: nowrap;
  overflow: hidden;
}
.dsh-inkboard-status-label { display: none; overflow: hidden; text-overflow: ellipsis; }
.dsh-inkboard-page .dsh-inkboard-status-label { display: inline; }
.dsh-inkboard-status-dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: var(--dsw-alias-state-idle-primary);
}
.dsh-inkboard-status.is-saved .dsh-inkboard-status-dot { background: var(--dsw-alias-state-success-primary); }
.dsh-inkboard-status.is-saving .dsh-inkboard-status-dot {
  background: var(--dsw-alias-state-warn-primary);
  animation: dsh-inkboard-pulse 1s ease-in-out infinite;
}
.dsh-inkboard-status.is-local .dsh-inkboard-status-dot { background: var(--dsw-alias-label-secondary); }
@keyframes dsh-inkboard-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
.dsh-inkboard-draw-dock.is-tidy { width: 92px; }
.dsh-inkboard-tidy-mode {
  width: 100%; min-height: 32px; border: none; border-radius: 8px; padding: 6px 4px;
  background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer;
  font-size: 11px; line-height: 1.25; text-align: center;
}
.dsh-inkboard-tidy-mode:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dsh-inkboard-tidy-mode.is-active,
.dsh-inkboard-tidy-mode.is-active:hover {
  background: #e4e0fb; color: #1e1b4b; box-shadow: inset 0 0 0 1px #c9c2f3;
}
.dsh-inkboard-more { position: relative; flex: none; }
.dsh-inkboard-more-menu {
  position: absolute; top: calc(100% + 6px); right: 0; z-index: 40;
  min-width: 148px; padding: 4px; border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 8px 24px -12px rgba(16, 24, 40, .28);
}
.dsh-inkboard-more-menu.is-down { top: calc(100% + 6px); bottom: auto; }
.dsh-inkboard-corner {
  position: absolute; right: 12px; bottom: 12px; z-index: 6;
  display: flex; align-items: center; gap: 8px;
  padding: 4px 6px 4px 10px; border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 92%, transparent);
  box-shadow: 0 6px 18px -12px rgba(16, 24, 40, .35);
}
.dsh-inkboard-corner .dsh-inkboard-status-label { display: none; }
.dsh-inkboard-corner .dsh-inkboard-status.is-saving .dsh-inkboard-status-label,
.dsh-inkboard-corner .dsh-inkboard-status.is-local .dsh-inkboard-status-label { display: inline; }
.dsh-inkboard-zoom {
  display: inline-flex;
  align-items: center;
  flex: none;
  height: 26px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 7px;
  background: var(--dsw-alias-bg-layer-1);
  overflow: hidden;
}
.dsh-inkboard-zoom-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.dsh-inkboard-zoom-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dsh-inkboard-zoom-value {
  min-width: 34px;
  text-align: center;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}
.dsh-inkboard-body {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
}
.dsh-inkboard-view-switch {
  display: inline-flex; flex: none; padding: 2px; margin-right: 8px;
  border-radius: 8px; background: var(--dsw-alias-bg-layer-2);
}
.dsh-inkboard-view-tab {
  height: 26px; padding: 0 10px; border: none; border-radius: 6px;
  background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 12px; cursor: pointer;
}
.dsh-inkboard-view-tab.is-active { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-weight: 600; }
.dsh-inkboard-ontology {
  position: absolute; inset: 0; z-index: 30;
  display: flex; flex-direction: column;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 94%, transparent);
}
.dsh-inkboard-ontology-bar {
  display: flex; align-items: center; gap: 12px;
  padding: 10px 14px; border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.dsh-inkboard-ontology-bar span { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-inkboard-ontology-bar .dsh-inkboard-btn { margin-left: auto; }
.dsh-inkboard-ontology-empty { padding: 28px 16px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.dsh-inkboard-ontology-scroll { flex: 1; overflow: auto; }
.dsh-inkboard-ontology-sheet { position: relative; }
.dsh-inkboard-ontology-lines { position: absolute; inset: 0; pointer-events: none; }
.dsh-inkboard-ontology-lines .is-hang { stroke: #8a919c; stroke-width: 1.4; }
.dsh-inkboard-ontology-lines .is-mention { stroke: #5aa7e6; stroke-width: 1.4; stroke-dasharray: 4 3; }
.dsh-inkboard-ontology-box {
  position: absolute; padding: 8px; overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 88%, transparent);
}
.dsh-inkboard-ontology-box-title {
  display: block; width: 100%; margin-bottom: 8px; padding: 0;
  border: none; background: transparent; text-align: left;
  font: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
}
.dsh-inkboard-ontology-node {
  position: absolute; display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
  width: 220px; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px;
  background: var(--dsw-alias-bg-base); text-align: left; cursor: pointer;
}
.dsh-inkboard-ontology-node.is-root { border-color: #8ebfe0; }
.dsh-inkboard-ontology-node-title {
  max-width: 100%; font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.dsh-inkboard-ontology-node-box { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dsh-inkboard-canvas {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 120px;
  overflow: hidden;
  touch-action: none;
  cursor: grab;
  user-select: none;
  background-color: var(--ib-canvas-bg);
  background-image: radial-gradient(circle, var(--ib-canvas-dot) 1px, transparent 1.3px);
  background-size: 20px 20px;
}
.dsh-inkboard-canvas:focus { outline: none; }
.dsh-inkboard-canvas.is-panning { cursor: grabbing; }
.dsh-inkboard-canvas.is-connecting { cursor: crosshair; }
.dsh-inkboard-world {
  position: absolute;
  left: 0;
  top: 0;
  transform-origin: 0 0;
  will-change: transform;
  contain: layout style;
}
.dsh-inkboard-edges {
  position: absolute;
  left: 0;
  top: 0;
  overflow: visible;
  pointer-events: none;
}
.dsh-inkboard-edge-hit {
  fill: none;
  stroke: transparent;
  stroke-width: 16;
  pointer-events: stroke;
  cursor: pointer;
}
.dsh-inkboard-edge-halo {
  fill: none;
  opacity: .16;
  stroke-linecap: round;
  pointer-events: none;
}
.dsh-inkboard-edge-line {
  fill: none;
  opacity: .88;
  stroke-linecap: round;
  pointer-events: none;
}
.dsh-inkboard-edge-arrow {
  stroke: none;
  pointer-events: none;
}
.dsh-inkboard-preview-layer {
  position: absolute;
  left: 0;
  top: 0;
  overflow: visible;
  pointer-events: none;
  z-index: 10;
}
.dsh-inkboard-preview-line {
  fill: none;
  stroke: var(--dsw-alias-brand-primary);
  stroke-width: 1.8;
  stroke-dasharray: 6 5;
  stroke-linecap: round;
  opacity: .9;
}
.dsh-inkboard-preview-dot {
  fill: var(--dsw-alias-bg-overlay);
  stroke: var(--dsw-alias-brand-primary);
  stroke-width: 2;
}
.dsh-inkboard-card {
  position: absolute;
  box-sizing: border-box;
  border: 1px solid var(--ib-card-border);
  border-radius: 12px;
  background: var(--ib-card-bg);
  color: var(--ib-card-ink);
  box-shadow: 0 1px 1px rgba(16, 24, 40, .04), 0 3px 10px -8px rgba(16, 24, 40, .22);
  cursor: grab;
  overflow: visible;
  z-index: 1;
  touch-action: none;
  transition: box-shadow .14s ease, transform .14s ease;
}
.dsh-inkboard-card-content {
  display: flex;
  flex-direction: column;
  gap: 5px;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  padding: 11px 13px 10px;
  overflow: hidden;
  border-radius: 11px;
}
.dsh-inkboard-card:hover {
  z-index: 2;
  transform: translateY(-1px);
  box-shadow: 0 2px 4px rgba(16, 24, 40, .06), 0 12px 24px -16px rgba(16, 24, 40, .38);
}
.dsh-inkboard-card.is-dragging { cursor: grabbing; transform: none; z-index: 5; }
.dsh-inkboard-guide {
  position: absolute;
  z-index: 4;
  pointer-events: none;
  background: var(--dsw-alias-brand-primary);
}
.dsh-inkboard-guide.is-x { top: -4000px; width: 1px; height: 8000px; }
.dsh-inkboard-guide.is-y { left: -4000px; height: 1px; width: 8000px; }
.dsh-inkboard-card.is-active {
  z-index: 3;
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
  box-shadow: 0 4px 16px -10px rgba(16, 24, 40, .34);
}
.dsh-inkboard-card.is-source {
  z-index: 4;
  outline: 2px dashed var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsh-inkboard-card.is-link-target {
  z-index: 3;
  outline: 2px solid var(--dsw-alias-state-success-primary);
  outline-offset: 2px;
}
.dsh-inkboard-card.is-editing {
  z-index: 6;
  cursor: text;
  transform: none;
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dsh-inkboard-card.is-editing .dsh-inkboard-card-content { padding: 0; }
.dsh-inkboard-card.is-connecting { cursor: crosshair; }
.dsh-inkboard-card.is-shape {
  border-color: transparent;
  background: transparent;
  box-shadow: none;
  border-radius: 0;
}
.dsh-inkboard-card.is-shape:hover,
.dsh-inkboard-card.is-shape.is-dragging,
.dsh-inkboard-card.is-shape.is-resizing { box-shadow: none; }
.dsh-inkboard-card.is-shape .dsh-inkboard-card-content {
  padding: 0;
  overflow: visible;
  border-radius: 0;
}
.dsh-inkboard-shape-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}
.dsh-inkboard-shape-svg ellipse,
.dsh-inkboard-shape-svg polygon,
.dsh-inkboard-shape-svg rect {
  fill: color-mix(in srgb, var(--ib-card-bg) 88%, white);
  stroke: color-mix(in srgb, var(--ib-card-ink) 55%, #64748b);
  stroke-width: 2.4;
  vector-effect: non-scaling-stroke;
}
.dsh-inkboard-card.is-shape.is-active .dsh-inkboard-shape-svg ellipse,
.dsh-inkboard-card.is-shape.is-active .dsh-inkboard-shape-svg polygon,
.dsh-inkboard-card.is-shape.is-active .dsh-inkboard-shape-svg rect {
  stroke: var(--dsw-alias-brand-primary);
  stroke-width: 2.8;
}
.dsh-inkboard-shape-label {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  padding: 12px;
  color: var(--ib-card-ink);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.35;
  text-align: center;
  white-space: pre-wrap;
  word-break: break-word;
  pointer-events: none;
}
.dsh-inkboard-card.is-shape.is-editing .dsh-inkboard-inline-editor {
  text-align: center;
  font-weight: 600;
}
.dsh-inkboard-menu-label {
  padding: 6px 9px 4px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
}
.dsh-inkboard-card-title {
  flex: none;
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: -.005em;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}
.dsh-inkboard-card-title.is-placeholder { opacity: .55; font-weight: 500; font-style: italic; }
.dsh-inkboard-card-content.has-images .dsh-inkboard-card-body {
  flex: 0 1 auto;
  -webkit-line-clamp: 3;
}
.dsh-inkboard-card-images {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dsh-inkboard-card-image-frame {
  flex: none;
  width: 100%;
  overflow: hidden;
  border-radius: 8px;
  background: transparent;
}
.dsh-inkboard-card-image {
  display: block;
  width: 100%;
  height: auto;
  pointer-events: none;
}
.dsh-inkboard-image-row {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  min-height: max-content;
}
.dsh-inkboard-image-thumbs {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 8px;
}
.dsh-inkboard-image-input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.dsh-inkboard-image-thumb {
  position: relative;
  flex: none;
  width: 56px;
  height: 56px;
  border-radius: 8px;
  overflow: hidden;
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-inkboard-image-thumb-img,
.dsh-inkboard-image-thumb img {
  display: block;
  position: static;
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 100%;
  object-fit: cover;
}
.dsh-inkboard-image-remove {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 16px;
  height: 16px;
  border: none;
  border-radius: 999px;
  background: rgba(15, 23, 42, .72);
  color: white;
  font-size: 12px;
  line-height: 16px;
  cursor: pointer;
}
.dsh-inkboard-card.is-active .dsh-inkboard-card-title,
.dsh-inkboard-card.is-active .dsh-inkboard-card-body {
  user-select: text;
  cursor: text;
}
.dsh-inkboard-extract-ghost {
  position: fixed;
  z-index: 80;
  max-width: 180px;
  padding: 4px 8px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 1.4;
  box-shadow: 0 8px 20px -12px rgba(16, 24, 40, .55);
  pointer-events: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dsh-inkboard-line {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 4px;
  min-height: 1.55em;
}
.dsh-inkboard-line-grip {
  flex: none;
  width: 12px;
  height: 16px;
  margin-top: 1px;
  padding: 0;
  border: none;
  background: transparent;
  opacity: 0;
  cursor: grab;
}
.dsh-inkboard-card:hover .dsh-inkboard-line-grip,
.dsh-inkboard-line:hover .dsh-inkboard-line-grip,
.dsh-inkboard-line-grip:focus-visible { opacity: 1; }
.dsh-inkboard-line-grip.is-empty { pointer-events: none; }
.dsh-inkboard-line-dots {
  display: grid;
  grid-template-columns: 3px 3px;
  gap: 2px;
  width: 8px;
  margin: 2px auto 0;
}
.dsh-inkboard-line-dots::before,
.dsh-inkboard-line-dots::after {
  content: '';
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #98a2b3;
  box-shadow: 0 5px 0 #98a2b3, 0 10px 0 #98a2b3;
}
.dsh-inkboard-line-text { min-width: 0; flex: 1; }
.dsh-inkboard-line.is-cited .dsh-inkboard-line-text { color: #2b6cb0; }
.dsh-inkboard-card-body.is-lines {
  display: block;
  overflow: visible;
  -webkit-line-clamp: unset;
  -webkit-box-orient: unset;
  white-space: normal;
  user-select: text;
}
.dsh-inkboard-card.is-active .dsh-inkboard-card-content { overflow: visible; }
.dsh-inkboard-card-body {
  flex: 1 1 auto;
  min-height: 0;
  font-size: 12px;
  line-height: 1.52;
  color: var(--ib-card-muted);
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: pre-wrap;
  word-break: break-word;
}
.dsh-inkboard-card-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
  flex: none;
  margin-top: auto;
  font-size: 10px;
  color: var(--ib-card-muted);
  opacity: .8;
}
.dsh-inkboard-inline-editor {
  display: block;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 11px 13px;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  overflow: auto;
  user-select: text;
  touch-action: auto;
}
.dsh-inkboard-inline-editor::placeholder {
  color: var(--ib-card-muted);
  opacity: .7;
}
.dsh-inkboard-mention {
  position: absolute;
  z-index: 8;
  top: calc(100% + 8px);
  left: 10px;
  min-width: 220px;
  max-width: 320px;
  padding: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-overlay);
  box-shadow: 0 14px 32px -12px rgba(15, 23, 42, .35);
}
.dsh-inkboard-mention-label {
  padding: 4px 8px 6px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
}
.dsh-inkboard-mention-empty {
  padding: 8px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.dsh-inkboard-mention-item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.dsh-inkboard-mention-item:hover,
.dsh-inkboard-mention-item.is-active { background: var(--dsw-alias-bg-layer-2); }
.dsh-inkboard-mention-item > svg { flex: none; color: var(--dsw-alias-label-secondary); }
.dsh-inkboard-mention-copy {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  gap: 1px;
}
.dsh-inkboard-mention-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-inkboard-mention-path {
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  opacity: .8;
}
.dsh-inkboard-mention-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 2px;
  padding: 0 1px;
  margin: 0 1px;
  border-radius: 3px;
  color: #5aa7e6;
  border-bottom: 1px solid color-mix(in srgb, #5aa7e6 55%, transparent);
  cursor: pointer;
}
.dsh-inkboard-mention-chip > svg { flex: none; align-self: center; opacity: .85; }
.dsh-inkboard-mention-chip:hover {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent);
  border-bottom-color: currentColor;
}
.dsh-inkboard-mention-chip.is-box {
  border-bottom-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, transparent);
}
.dsh-inkboard-mention-kind {
  flex: none;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 10px;
  line-height: 1.5;
}
.dsh-inkboard-mention-kind.is-box {
  background: color-mix(in srgb, #2f6f4e 12%, transparent);
  color: #2f6f4e;
}
.dsh-inkboard-card-mentions {
  margin-left: 4px;
  font-size: 10px;
  opacity: .8;
}
.dsh-inkboard-card-handle {
  position: absolute;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  padding: 0;
  border: 1.5px solid var(--dsw-alias-brand-primary);
  border-radius: 50%;
  background: var(--dsw-alias-bg-overlay);
  box-shadow: 0 1px 3px rgba(15, 23, 42, .18);
  opacity: 0;
  transition: opacity .12s ease, background .12s ease;
  cursor: crosshair;
}
.dsh-inkboard-card-handle.is-right { right: -8px; top: 50%; transform: translateY(-50%); }
.dsh-inkboard-card-handle.is-left { left: -8px; top: 50%; transform: translateY(-50%); }
.dsh-inkboard-card-handle.is-top { top: -8px; left: 50%; transform: translateX(-50%); }
.dsh-inkboard-card-handle.is-bottom { bottom: -8px; left: 50%; transform: translateX(-50%); }
.dsh-inkboard-card:hover .dsh-inkboard-card-handle,
.dsh-inkboard-card.is-active .dsh-inkboard-card-handle,
.dsh-inkboard-card.is-source .dsh-inkboard-card-handle { opacity: 1; }
.dsh-inkboard-card-handle:hover { background: var(--dsw-alias-brand-primary); }
.dsh-inkboard-handle-dot {
  width: 5px;
  height: 5px;
  border-radius: 1px;
  background: var(--dsw-alias-brand-primary);
  transform: rotate(45deg);
}
.dsh-inkboard-card-handle:hover .dsh-inkboard-handle-dot { background: #fff; }
.dsh-inkboard-resize {
  position: absolute;
  z-index: 5;
  width: 12px;
  height: 12px;
  border: 1.5px solid var(--dsw-alias-brand-primary);
  border-radius: 50%;
  background: var(--dsw-alias-bg-overlay);
  box-shadow: 0 1px 3px rgba(15, 23, 42, .18);
  opacity: 0;
  pointer-events: none;
  transition: opacity .12s ease, transform .12s ease;
  touch-action: none;
}
.dsh-inkboard-resize.is-nw { left: -6px; top: -6px; cursor: nwse-resize; }
.dsh-inkboard-resize.is-ne { right: -6px; top: -6px; cursor: nesw-resize; }
.dsh-inkboard-resize.is-sw { left: -6px; bottom: -6px; cursor: nesw-resize; }
.dsh-inkboard-resize.is-se { right: -6px; bottom: -6px; cursor: nwse-resize; }
.dsh-inkboard-card:hover .dsh-inkboard-resize,
.dsh-inkboard-card.is-active .dsh-inkboard-resize,
.dsh-inkboard-card.is-resizing .dsh-inkboard-resize {
  opacity: 1;
  pointer-events: auto;
}
.dsh-inkboard-resize:hover { transform: scale(1.18); }
.dsh-inkboard-card.is-resizing {
  z-index: 6;
  transform: none;
  transition: none;
  box-shadow: 0 12px 28px -18px rgba(15, 23, 42, .45);
}
@media (hover: none) {
  .dsh-inkboard-card-handle { opacity: .75; }
  .dsh-inkboard-resize { opacity: .8; pointer-events: auto; }
}
.dsh-inkboard-question-branch.is-nested { margin-left: 12px; }
.dsh-inkboard-questions {
  width: 220px;
  flex: none;
  overflow: auto;
  border-right: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  padding: 10px 8px;
}
.dsh-inkboard-questions.is-collapsed { width: 30px; padding: 10px 0; overflow: visible; }
.dsh-inkboard-questions-rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 100%;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  padding: 0;
}
.dsh-inkboard-questions-rail:hover { color: var(--dsw-alias-label-primary); }
.dsh-inkboard-questions-rail-label {
  writing-mode: vertical-rl;
  font-size: 11px;
  letter-spacing: .08em;
}
.dsh-inkboard-questions-count {
  min-width: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 10px;
  line-height: 16px;
  text-align: center;
}
.dsh-inkboard-questions-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 8px; }
.dsh-inkboard-questions-title { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 600; }
.dsh-inkboard-questions-tools { display: inline-flex; align-items: center; gap: 2px; }
.dsh-inkboard-questions-collapse {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.dsh-inkboard-questions-collapse:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dsh-inkboard-questions-empty {
  color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px;
  border: none; background: transparent; padding: 0; cursor: pointer;
}
.dsh-inkboard-questions-empty:disabled { cursor: default; }
.dsh-inkboard-question-row { display: flex; align-items: center; border-radius: 6px; }
.dsh-inkboard-question-row.is-drop { background: var(--dsw-alias-bg-layer-2); }
.dsh-inkboard-question-row { flex-wrap: wrap; }
.dsh-inkboard-question-row .dsh-inkboard-question { flex: 1; min-width: 0; }
.dsh-inkboard-question-link {
  flex: 1 0 100%; margin: 0 0 2px 16px; padding: 1px 4px;
  border: none; border-radius: 4px; background: transparent;
  color: #5aa7e6; font: inherit; font-size: 11px; line-height: 1.3; text-align: left;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer;
}
.dsh-inkboard-question-link:hover { background: color-mix(in srgb, #5aa7e6 12%, transparent); }
.dsh-inkboard-question-add {
  flex: none; width: 22px; height: 22px; border: none; border-radius: 6px;
  background: transparent; color: inherit; cursor: pointer;
}
.dsh-inkboard-question-add:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-inkboard-edge-label { font-size: 11px; fill: var(--dsw-alias-label-secondary); pointer-events: none; }
.dsh-inkboard-canvas.is-drawing,
.dsh-inkboard-canvas.is-presenting { cursor: crosshair; }
.dsh-inkboard-canvas.is-selecting { cursor: default; }
.dsh-inkboard-export-layer { position: fixed; inset: 0; z-index: 60; background: transparent; }
.dsh-inkboard-export-pop {
  position: fixed;
  width: 268px;
  padding: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-overlay);
  box-shadow: 0 16px 40px rgba(15, 23, 42, .2), 0 2px 8px rgba(15, 23, 42, .08);
}
.dsh-inkboard-export-head {
  padding: 6px 8px 8px;
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-state-idle-primary);
}
.dsh-inkboard-export-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 9px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-text-primary);
  text-align: left;
  cursor: pointer;
}
.dsh-inkboard-export-toggle {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0 4px 6px;
  padding: 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-text-primary) 4%, transparent);
  cursor: pointer;
}
.dsh-inkboard-export-toggle input { margin: 1px 0 0; flex: none; }
.dsh-inkboard-export-toggle-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dsh-inkboard-export-toggle-copy strong { font-size: 12px; font-weight: 600; }
.dsh-inkboard-export-toggle-copy span { font-size: 11px; line-height: 1.45; color: var(--dsw-alias-state-idle-primary); }
.dsh-inkboard-export-item:hover { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); }
.dsh-inkboard-export-item:disabled { opacity: .5; cursor: default; }
.dsh-inkboard-export-item svg { margin-top: 1px; flex: none; color: var(--dsw-alias-state-idle-primary); }
.dsh-inkboard-export-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dsh-inkboard-export-copy strong { font-size: 12px; font-weight: 600; }
.dsh-inkboard-export-copy span { font-size: 11px; line-height: 1.45; color: var(--dsw-alias-state-idle-primary); }
.dsh-inkboard-export-sep { height: 1px; margin: 6px 4px; background: var(--dsw-alias-border-l1); }
.dsh-inkboard-export-hint { padding: 0 8px 8px; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-state-idle-primary); }
.dsh-inkboard-obsidian { padding: 0 8px 8px; display: flex; flex-direction: column; gap: 6px; }
.dsh-inkboard-obsidian-vault { font-size: 12px; font-weight: 600; }
.dsh-inkboard-obsidian-select,
.dsh-inkboard-obsidian-folder input {
  width: 100%;
  padding: 4px 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 6px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-text-primary);
  font: inherit;
  font-size: 11px;
}
.dsh-inkboard-obsidian-row { display: flex; flex-direction: column; gap: 6px; }
.dsh-inkboard-obsidian-folder { display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--dsw-alias-state-idle-primary); }
.dsh-inkboard-export-error {
  margin: 4px 8px 6px;
  font-size: 11px;
  color: var(--dsw-alias-state-error-primary);
}
.dsh-inkboard-marquee {
  position: absolute; border: 1.5px solid var(--dsw-alias-brand-primary); border-radius: 2px;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent);
  pointer-events: none; z-index: 8;
}
.dsh-inkboard-group {
  position: absolute; z-index: 0; box-sizing: border-box;
  border: 1.5px solid; border-radius: 18px; cursor: grab;
}
.dsh-inkboard-group.is-selected { box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, transparent); }
.dsh-inkboard-group-pill {
  position: absolute; left: 16px; top: -14px; max-width: calc(100% - 32px);
  height: 28px; padding: 0 12px; border: 0; border-radius: 999px;
  font-size: 13px; font-weight: 650; letter-spacing: -0.01em; line-height: 28px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: text;
}
.dsh-inkboard-group-pill.is-editing { width: min(240px, calc(100% - 32px)); outline: none; }
.dsh-inkboard-group-tools {
  position: absolute; top: 8px; right: 8px; z-index: 2;
  display: flex; gap: 4px; padding: 4px; border-radius: 999px;
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 1px 4px rgba(16, 24, 40, .12);
}
.dsh-inkboard-group-dot {
  width: 14px; height: 14px; padding: 0; border: 1px solid rgba(16, 24, 40, .12);
  border-radius: 50%; cursor: pointer;
}
.dsh-inkboard-group-dot.is-active { box-shadow: 0 0 0 2px var(--dsw-alias-label-primary); }
.dsh-inkboard-canvas.is-hand, .dsh-inkboard-canvas.is-hand .dsh-inkboard-group { cursor: grab; }
.dsh-inkboard-selection-bar {
  position: absolute; z-index: 9; display: flex; pointer-events: auto;
}
.dsh-inkboard-selection-action {
  height: 32px; min-width: 72px; padding: 0 16px; border: 0; border-radius: 10px;
  background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-base);
  font-size: 13px; font-weight: 650; line-height: 32px; white-space: nowrap; cursor: pointer;
}
.dsh-inkboard-selection-action.is-quiet {
  min-width: 0; background: transparent; color: var(--dsw-alias-label-secondary);
}
.dsh-inkboard-selection-bar { gap: 2px; padding: 2px; border-radius: 12px; background: var(--dsw-alias-bg-layer-1); box-shadow: 0 6px 16px -10px rgba(16, 24, 40, .4); }
.dsh-inkboard-group.is-nested { z-index: 1; }
.dsh-inkboard-canvas.is-drawing .dsh-inkboard-card,
.dsh-inkboard-canvas.is-drawing .dsh-inkboard-stroke-hit,
.dsh-inkboard-canvas.is-drawing .dsh-inkboard-group,
.dsh-inkboard-canvas.is-drawing .dsh-inkboard-figure,
.dsh-inkboard-canvas.is-presenting .dsh-inkboard-card,
.dsh-inkboard-canvas.is-presenting .dsh-inkboard-stroke-hit,
.dsh-inkboard-canvas.is-presenting .dsh-inkboard-group,
.dsh-inkboard-canvas.is-presenting .dsh-inkboard-figure { pointer-events: none; }
.dsh-inkboard-draw-dock {
  flex: none; display: flex; flex-direction: column; gap: 4px;
  width: 48px; padding: 8px; overflow: auto;
  border-left: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base);
}
.dsh-inkboard-draw-tool.is-saved { position: relative; }
.dsh-inkboard-draw-mark {
  position: absolute; top: 4px; right: 4px; width: 5px; height: 5px; border-radius: 50%;
  background: var(--dsw-alias-brand-primary); pointer-events: none;
}
.dsh-inkboard-draw-tool {
  width: 32px; height: 32px; border: none; border-radius: 8px; padding: 0;
  background: transparent; color: inherit; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
}
.dsh-inkboard-draw-tool:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-inkboard-draw-tool.is-active,
.dsh-inkboard-draw-tool.is-active:hover {
  background: #e4e0fb;
  color: #1e1b4b;
  box-shadow: inset 0 0 0 1px #c9c2f3;
}
body[data-ds-dark-theme] .dsh-inkboard-draw-tool.is-active,
body[data-ds-dark-theme] .dsh-inkboard-draw-tool.is-active:hover {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 32%, transparent);
  color: #f4f1ea;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-brand-primary) 70%, transparent);
}
.dsh-inkboard-draw-sep { height: 1px; margin: 4px 4px; background: var(--dsw-alias-border-l1); }
.dsh-inkboard-strokes { position: absolute; inset: 0; width: 1px; height: 1px; overflow: visible; pointer-events: none; }
.dsh-inkboard-present-layer { position: absolute; inset: 0; width: 1px; height: 1px; overflow: visible; pointer-events: none; z-index: 8; }
.dsh-inkboard-present-stroke { fill: none; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
.dsh-inkboard-present-stroke.is-marker { stroke: #f5d76e; stroke-width: 14; opacity: .55; }
.dsh-inkboard-present-stroke.is-pen { stroke: #c2410c; stroke-width: 3.2; opacity: .92; }
.dsh-inkboard-present-hint {
  position: absolute; left: 12px; top: 12px; z-index: 10;
  display: inline-flex; align-items: center; gap: 6px;
  max-width: calc(100% - 24px); height: 28px; padding: 0 10px;
  border-radius: 999px; background: color-mix(in srgb, #f5d76e 82%, white);
  color: #5c4308; font-size: 12px; font-weight: 650;
  box-shadow: 0 4px 14px rgba(16, 24, 40, .12); pointer-events: none;
}
.dsh-inkboard-draw-dock.is-present .dsh-inkboard-draw-tool.is-active {
  background: #fde68a; color: #5c4308; box-shadow: inset 0 0 0 1px #f5d76e;
}
.dsh-inkboard-stroke, .dsh-inkboard-stroke-halo { pointer-events: none; }
.dsh-inkboard-stroke-hit { fill: none; stroke: transparent; stroke-width: 14; cursor: pointer; pointer-events: stroke; }
.dsh-inkboard-stroke-halo { fill: none; stroke: var(--dsw-alias-brand-primary); stroke-width: 7; stroke-linecap: round; opacity: .35; }
.dsh-inkboard-stroke { fill: none; stroke: #2c2a26; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.dsh-inkboard-stroke.is-shape { fill: color-mix(in srgb, #dbe7ff 82%, white); stroke: #3d4d66; }
.dsh-inkboard-stroke-handle {
  fill: #fff;
  stroke: var(--dsw-alias-brand-primary);
  stroke-width: 1.6;
  cursor: grab;
  pointer-events: all;
}
.dsh-inkboard-stroke-handle:active { cursor: grabbing; }

.dsh-inkboard-stroke-arrow { fill: #2c2a26; }
body[data-ds-dark-theme] .dsh-inkboard-stroke-arrow { fill: #f4f1ea; }
body[data-ds-dark-theme] .dsh-inkboard-stroke { stroke: #f4f1ea; }
.dsh-inkboard-question, .dsh-inkboard-question-child {
  display: block; width: 100%; text-align: left; border: none; background: transparent;
  color: inherit; font: inherit; font-size: 12px; padding: 4px 6px; border-radius: 6px; cursor: pointer;
}
.dsh-inkboard-question-child { pointer-events: auto; }
.dsh-inkboard-question.is-active, .dsh-inkboard-question:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-inkboard-question-child { padding-left: 16px; color: var(--dsw-alias-label-secondary); }
.dsh-inkboard-card-type { flex: none; font-size: 10px; letter-spacing: .04em; color: var(--ib-card-muted); }
.dsh-inkboard-card-details {
  position: absolute; top: 6px; right: 28px; z-index: 4;
  width: 22px; height: 22px; border: none; border-radius: 6px; padding: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: color-mix(in srgb, var(--ib-card-bg) 88%, transparent);
  color: var(--ib-card-muted, var(--dsw-alias-label-secondary)); cursor: pointer;
}
.dsh-inkboard-card-details:hover,
.dsh-inkboard-card-details.is-on { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.dsh-inkboard-card.is-tag-dim { opacity: .28; }
.dsh-inkboard-card-tags {
  display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px;
}
.dsh-inkboard-tag, .dsh-inkboard-tag-option, .dsh-inkboard-tag-row, .dsh-inkboard-tag-card {
  border: none; background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent);
  color: inherit; border-radius: 999px; font: inherit; font-size: 11px; cursor: pointer;
}
.dsh-inkboard-tag { padding: 1px 7px; }
.dsh-inkboard-tag.is-add { background: transparent; color: var(--dsw-alias-label-secondary); }
.dsh-inkboard-tag.is-on, .dsh-inkboard-tag-row.is-on, .dsh-inkboard-tag-option.is-on {
  background: color-mix(in srgb, #5aa7e6 18%, transparent); color: #24679d;
}
.dsh-inkboard-tag-picker-backdrop { position: fixed; inset: 0; z-index: 39; }
.dsh-inkboard-tag-picker {
  position: fixed; z-index: 40; width: 232px; padding: 8px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1); box-shadow: 0 12px 32px rgba(16, 24, 40, .16);
}
.dsh-inkboard-tag-picker-list { max-height: 180px; overflow: auto; margin: 6px 0; }
.dsh-inkboard-tag-option, .dsh-inkboard-tag-row {
  display: flex; width: 100%; align-items: center; justify-content: space-between;
  border-radius: 8px; padding: 6px 8px; text-align: left;
}
.dsh-inkboard-tag-picker-actions, .dsh-inkboard-tag-create, .dsh-inkboard-tag-main-actions {
  display: flex; gap: 6px;
}
.dsh-inkboard-library {
  width: min(1180px, calc(100vw - 40px)); height: min(820px, calc(100vh - 40px));
  display: flex; flex-direction: column; border-radius: 16px; overflow: hidden;
  background: #eceae6; border: 1px solid var(--dsw-alias-border-l1);
}
.dsh-inkboard-library .dsh-inkboard-tags-head { gap: 12px; background: #f7f6f3; }
.dsh-inkboard-library-tabs { display: flex; gap: 6px; }
.dsh-inkboard-input.is-library-search { flex: 1; max-width: 360px; }
.dsh-inkboard-library-grid {
  flex: 1; min-height: 0; overflow: auto; padding: 16px 18px 22px;
  display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px;
  align-content: start;
}
.dsh-inkboard-library-card {
  position: relative; display: flex; min-height: 188px;
  border: 1px solid rgba(16, 24, 40, .06); border-radius: 14px;
  background: #fff; box-shadow: 0 1px 2px rgba(16, 24, 40, .04);
  transition: transform .16s ease, box-shadow .16s ease;
}
.dsh-inkboard-library-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 10px 24px rgba(16, 24, 40, .1);
}
.dsh-inkboard-library-body {
  display: flex; flex-direction: column; align-items: stretch; gap: 8px;
  width: 100%; min-height: 188px; padding: 16px 16px 14px;
  border: none; border-radius: 14px; background: transparent; text-align: left; cursor: pointer;
}
.dsh-inkboard-library-card strong { font-size: 16px; font-weight: 650; letter-spacing: -.01em; }
.dsh-inkboard-library-copy {
  flex: 1; color: #4b5563; font-size: 13px; line-height: 1.55; white-space: pre-wrap;
  display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden;
}
.dsh-inkboard-library-card .dsh-inkboard-mention-chip { color: #2b6cb0; }
.dsh-inkboard-library-body > span { color: #9aa1ab; font-size: 11px; }
.dsh-inkboard-library-open {
  position: absolute; top: 8px; right: 8px; z-index: 1;
  width: 24px; height: 24px; border: none; border-radius: 7px;
  display: none; align-items: center; justify-content: center;
  background: #f4f2ee; color: #4b5563; cursor: pointer;
}
.dsh-inkboard-library-card:hover .dsh-inkboard-library-open { display: inline-flex; }
.dsh-inkboard-library-card.is-box { background: #f8fbfe; }
body[data-ds-dark-theme] .dsh-inkboard-library { background: #1c1b19; }
body[data-ds-dark-theme] .dsh-inkboard-library-card { background: #262522; border-color: rgba(255,255,255,.06); }
.dsh-inkboard-tags-panel {
  width: min(1080px, calc(100vw - 48px)); height: min(760px, calc(100vh - 48px));
  display: flex; flex-direction: column; border-radius: 16px; overflow: hidden;
  background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1);
}
.dsh-inkboard-tags-head, .dsh-inkboard-tags-layout { display: flex; }
.dsh-inkboard-tags-head { align-items: center; justify-content: space-between; padding: 12px 14px; }
.dsh-inkboard-tags-layout { min-height: 0; flex: 1; }
.dsh-inkboard-tags-side, .dsh-inkboard-tags-main { min-width: 0; overflow: auto; padding: 8px 12px 14px; }
.dsh-inkboard-tags-side { width: 280px; border-right: 1px solid var(--dsw-alias-border-l1); }
.dsh-inkboard-tags-main-head { display: flex; align-items: baseline; justify-content: space-between; padding: 8px 4px 12px; }
.dsh-inkboard-tag-table { border-top: 1px solid var(--dsw-alias-border-l1); }
.dsh-inkboard-tag-table-head, .dsh-inkboard-tag-card {
  display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(160px, .8fr); gap: 12px;
  width: 100%; align-items: center; border: none; border-bottom: 1px solid var(--dsw-alias-border-l1);
  border-radius: 0; background: transparent; text-align: left;
}
.dsh-inkboard-tag-table-head { padding: 8px 10px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-inkboard-tag-card { padding: 11px 10px; font-size: 14px; }
.dsh-inkboard-tag-card:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-inkboard-tags-main { flex: 1; }
.dsh-inkboard-tag-group { margin: 8px 0; }
.dsh-inkboard-tag-group-name { display: flex; justify-content: space-between; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dsh-inkboard-tag-mini { border: none; background: transparent; color: inherit; cursor: pointer; }
.dsh-inkboard-tag-card {
  display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
  width: 100%; margin-bottom: 6px; padding: 8px 10px; text-align: left;
}
.dsh-inkboard-tag-empty { padding: 8px; color: var(--dsw-alias-label-secondary); font-size: 12px; }

.dsh-inkboard-card-body.is-empty { color: var(--dsw-alias-label-tertiary); cursor: text; }
.dsh-inkboard-question-mark {
  position: absolute; top: 6px; right: 6px; z-index: 2;
  width: 18px; height: 18px; border: none; border-radius: 999px; padding: 0;
  background: transparent; color: transparent; font-size: 12px; font-weight: 700; line-height: 18px;
  cursor: pointer;
}
.dsh-inkboard-card:hover .dsh-inkboard-question-mark,
.dsh-inkboard-card.is-active .dsh-inkboard-question-mark,
.dsh-inkboard-question-mark.is-on {
  background: color-mix(in srgb, #5aa7e6 16%, transparent);
  color: #5aa7e6;
}
.dsh-inkboard-question-mark.is-on { background: #5aa7e6; color: #fff; }
.dsh-inkboard-card[data-uses="1"] { --ib-use: .08; }
.dsh-inkboard-card[data-uses="2"] { --ib-use: .16; }
.dsh-inkboard-card[data-uses="3"] { --ib-use: .24; }
.dsh-inkboard-card[data-uses="4"] { --ib-use: .32; }
.dsh-inkboard-card[data-uses="5"] { --ib-use: .4; }
.dsh-inkboard-card[data-uses="6"] { --ib-use: .48; }
.dsh-inkboard-card[data-uses="7"] { --ib-use: .56; }
.dsh-inkboard-card[data-uses="8"] { --ib-use: .64; }
.dsh-inkboard-card[data-uses] { box-shadow: inset 0 0 0 999px color-mix(in srgb, var(--ib-card-ink) var(--ib-use, 0%), transparent); }
.dsh-inkboard-figure {
  position: absolute; box-sizing: border-box;
  border: 1.5px solid color-mix(in srgb, var(--dsw-alias-label-primary) 55%, transparent);
  border-radius: 255px 18px 225px 16px / 18px 225px 16px 255px;
  background: color-mix(in srgb, var(--ib-canvas-bg) 72%, transparent);
}
.dsh-inkboard-figure .dsh-inkboard-resize { right: 4px; bottom: 4px; }
.dsh-inkboard-figure.is-active { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 3px; }
.dsh-inkboard-figure.is-mindmap { border: none; background: transparent; border-radius: 0; }
.dsh-inkboard-figure.is-mindmap.is-active { outline: none; }
.dsh-inkboard-mindmap-lines { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
.dsh-inkboard-mindmap-lines path { fill: none; stroke: #8a919c; stroke-width: 1.6; vector-effect: non-scaling-stroke; }
.dsh-inkboard-figure.is-mindmap .dsh-inkboard-slot { border: none; background: transparent; padding: 0; }
.dsh-inkboard-figure.is-mindmap .dsh-inkboard-slot-card,
.dsh-inkboard-figure.is-mindmap .dsh-inkboard-slot-empty {
  display: flex; align-items: center; height: 100%; margin: 0; border-radius: 12px; padding: 0 12px;
}
.dsh-inkboard-figure.is-mindmap .dsh-inkboard-slot-empty {
  border: 1px dashed color-mix(in srgb, var(--dsw-alias-label-primary) 28%, transparent);
  justify-content: center;
}
.dsh-inkboard-figure.is-mindmap .dsh-inkboard-slot-card { position: relative; }
.dsh-inkboard-slot-clear {
  position: absolute; top: 4px; right: 6px; color: var(--dsw-alias-label-secondary); font-size: 14px;
}
.dsh-inkboard-figure-title { position: absolute; top: -22px; left: 8px; font-size: 12px; font-weight: 600; }
.dsh-inkboard-slot {
  position: absolute; box-sizing: border-box; overflow: hidden; padding: 6px; border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 28%, transparent);
}
.dsh-inkboard-slot-label, .dsh-inkboard-slot-empty { display: block; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dsh-inkboard-slot-card {
  display: block; width: 100%; margin-top: 6px; border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: inherit; font: inherit;
  font-size: 12px; text-align: left; padding: 6px; cursor: pointer;
}
.dsh-inkboard-field, .dsh-inkboard-field-row { display: flex; flex-direction: column; gap: 4px; }
.dsh-inkboard-field-row { flex-direction: row; align-items: center; }
.dsh-inkboard-field-row > .dsh-inkboard-input { min-width: 0; }
.dsh-inkboard-field-row > .dsh-inkboard-btn { flex: none; }
.dsh-inkboard-select, .dsh-inkboard-field .dsh-inkboard-input { width: 100%; }
.dsh-inkboard-dialog {
  position: absolute; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 30%, transparent);
}
.dsh-inkboard-dialog-card {
  width: min(440px, calc(100% - 32px)); display: flex; flex-direction: column; gap: 10px; padding: 16px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1);
}
.dsh-inkboard-dialog-title { font-weight: 600; }
.dsh-inkboard-dialog-copy, .dsh-inkboard-draft { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-inkboard-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; }
.dsh-inkboard-card[data-color="white"] {
  --ib-card-bg: var(--dsw-alias-bg-layer-1);
  --ib-card-border: var(--dsw-alias-border-l1);
  --ib-card-ink: var(--dsw-alias-label-primary);
  --ib-card-muted: var(--dsw-alias-label-secondary);
}
.dsh-inkboard-card[data-color="yellow"] {
  --ib-card-bg: #fff6c9; --ib-card-border: #ead57c; --ib-card-ink: #4a3b0a; --ib-card-muted: #796724;
}
.dsh-inkboard-card[data-color="orange"] {
  --ib-card-bg: #ffe5cc; --ib-card-border: #efbe8d; --ib-card-ink: #51300f; --ib-card-muted: #855a31;
}
.dsh-inkboard-card[data-color="green"] {
  --ib-card-bg: #d9f2e1; --ib-card-border: #a3d4b4; --ib-card-ink: #123d22; --ib-card-muted: #3f6e51;
}
.dsh-inkboard-card[data-color="blue"] {
  --ib-card-bg: #dbe9ff; --ib-card-border: #a8c5ec; --ib-card-ink: #102c4e; --ib-card-muted: #3d5f87;
}
.dsh-inkboard-card[data-color="purple"] {
  --ib-card-bg: #e8e0ff; --ib-card-border: #c2b0ef; --ib-card-ink: #2f1c55; --ib-card-muted: #5e4a84;
}
.dsh-inkboard-card[data-color="pink"] {
  --ib-card-bg: #ffe0e8; --ib-card-border: #f0b1c1; --ib-card-ink: #511b2b; --ib-card-muted: #864557;
}
.dsh-inkboard-card[data-color="gray"] {
  --ib-card-bg: #eceff3; --ib-card-border: #c9d0d8; --ib-card-ink: #252b32; --ib-card-muted: #5c6570;
}
body[data-ds-dark-theme] .dsh-inkboard-card[data-color="white"] {
  --ib-card-bg: var(--dsw-alias-bg-layer-1);
  --ib-card-border: var(--dsw-alias-border-l1);
  --ib-card-ink: var(--dsw-alias-label-primary);
  --ib-card-muted: var(--dsw-alias-label-secondary);
}
body[data-ds-dark-theme] .dsh-inkboard-card[data-color="yellow"] {
  --ib-card-bg: #3a351b; --ib-card-border: #5d5428; --ib-card-ink: #f5e8ad; --ib-card-muted: #c7ba79;
}
body[data-ds-dark-theme] .dsh-inkboard-card[data-color="orange"] {
  --ib-card-bg: #3c2a1b; --ib-card-border: #62452c; --ib-card-ink: #f6d6b5; --ib-card-muted: #c99a6c;
}
body[data-ds-dark-theme] .dsh-inkboard-card[data-color="green"] {
  --ib-card-bg: #1d3226; --ib-card-border: #355843; --ib-card-ink: #c9ecd6; --ib-card-muted: #8fbea0;
}
body[data-ds-dark-theme] .dsh-inkboard-card[data-color="blue"] {
  --ib-card-bg: #1c2b3e; --ib-card-border: #345174; --ib-card-ink: #cfe2ff; --ib-card-muted: #90b1d8;
}
body[data-ds-dark-theme] .dsh-inkboard-card[data-color="purple"] {
  --ib-card-bg: #2a2340; --ib-card-border: #4b3d6f; --ib-card-ink: #e3dbff; --ib-card-muted: #b3a2d8;
}
body[data-ds-dark-theme] .dsh-inkboard-card[data-color="pink"] {
  --ib-card-bg: #392430; --ib-card-border: #5c3949; --ib-card-ink: #ffd9e4; --ib-card-muted: #d49aab;
}
body[data-ds-dark-theme] .dsh-inkboard-card[data-color="gray"] {
  --ib-card-bg: #2a2e33; --ib-card-border: #424950; --ib-card-ink: #e1e6ec; --ib-card-muted: #a1a9b3;
}
.dsh-inkboard-inspector-body { position: relative; flex: 1 1 auto; min-height: 120px; }
.dsh-inkboard-body-read {
  position: absolute; inset: 0; z-index: 1; overflow: auto;
  padding: 8px 2px; color: var(--dsw-alias-label-primary);
  font-size: 14px; line-height: 1.65; white-space: pre-wrap; pointer-events: none;
}
.dsh-inkboard-body-read .is-empty { color: var(--dsw-alias-label-tertiary); }
.dsh-inkboard-body-read .dsh-inkboard-mention-chip,
.dsh-inkboard-body-read.is-lines,
.dsh-inkboard-body-read .dsh-inkboard-line-grip { pointer-events: auto; }
.dsh-inkboard-inspector-body:focus-within .dsh-inkboard-body-read { display: none; }
.dsh-inkboard-inspector.is-wide {
  position: absolute; inset: 12px; z-index: 8;
  flex: none; width: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px;
  box-shadow: 0 18px 48px rgba(16, 24, 40, .18);
}
.dsh-inkboard-inspector {
  box-sizing: border-box;
  flex: 0 0 clamp(320px, 30%, 420px);
  width: clamp(320px, 30%, 420px);
  height: 100%;
  min-width: 0;
  max-height: none;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px 22px 18px;
  border-top: none;
  border-left: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
}
.dsh-inkboard-inspector-head {
  position: sticky;
  top: -20px;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 14px 0 8px;
  background: var(--dsw-alias-bg-base);
}
.dsh-inkboard-inspector-heading {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.dsh-inkboard-inspector-type-icon {
  display: inline-flex;
  flex: none;
  color: var(--dsw-alias-label-secondary);
}
.dsh-inkboard-inspector-color-dot {
  width: 7px;
  height: 7px;
  flex: none;
  margin-left: 1px;
  border: 1px solid rgba(15, 23, 42, .16);
  border-radius: 50%;
}
.dsh-inkboard-inspector .dsh-inkboard-input.is-inspector-title {
  height: auto;
  min-height: 36px;
  padding: 3px 0;
  border-color: transparent;
  border-radius: 8px;
  background: transparent;
  font-size: 21px;
  font-weight: 700;
  line-height: 1.28;
}
.dsh-inkboard-inspector .dsh-inkboard-input.is-inspector-title:hover {
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-inkboard-inspector .dsh-inkboard-input.is-inspector-title:focus {
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l1);
}
.dsh-inkboard-inspector .dsh-inkboard-textarea.is-inspector-body {
  min-height: 220px;
  padding: 4px 0;
  border-color: transparent;
  background: transparent;
  font-size: 14px;
  line-height: 1.7;
  color: transparent;
  caret-color: var(--dsw-alias-label-primary);
}
.dsh-inkboard-inspector-body:focus-within .dsh-inkboard-textarea.is-inspector-body {
  color: var(--dsw-alias-label-primary);
}
.dsh-inkboard-inspector .dsh-inkboard-textarea.is-inspector-body:hover {
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-inkboard-inspector .dsh-inkboard-textarea.is-inspector-body:focus {
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l1);
}
.dsh-inkboard-inspector .dsh-inkboard-input::placeholder,
.dsh-inkboard-inspector .dsh-inkboard-textarea::placeholder {
  color: var(--dsw-alias-label-secondary);
  opacity: .7;
}
.dsh-inkboard-inspector .dsh-inkboard-textarea.is-inspector-body::placeholder {
  color: transparent;
}
.dsh-inkboard-inspector-body:focus-within .dsh-inkboard-textarea.is-inspector-body::placeholder {
  color: var(--dsw-alias-label-secondary);
  opacity: .7;
}
.dsh-inkboard-inspector-tools {
  display: flex;
  align-items: center;
  gap: 2px;
}
.dsh-inkboard-icon-btn.is-danger { color: var(--dsw-alias-state-error-primary); }
.dsh-inkboard-icon-btn.is-danger:hover {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
  color: var(--dsw-alias-state-error-primary);
}
.dsh-inkboard-kicker {
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: .04em;
}
.dsh-inkboard-input,
.dsh-inkboard-textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 6px 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 7px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  outline: none;
}
.dsh-inkboard-input:focus,
.dsh-inkboard-textarea:focus { border-color: var(--dsw-alias-brand-primary); }
.dsh-inkboard-input.is-title { font-size: 13px; font-weight: 600; }
.dsh-inkboard-textarea { resize: none; min-height: 74px; line-height: 1.5; }
.dsh-inkboard-inspector > * { flex-shrink: 0; }
.dsh-inkboard-inspector .dsh-inkboard-textarea { flex: 1 1 auto; min-height: 120px; }
.dsh-inkboard-inspector .dsh-inkboard-inspector-actions { margin-top: auto; }
.dsh-inkboard-colors {
  display: flex;
  align-items: center;
  flex: none;
  flex-wrap: wrap;
  gap: 6px;
  position: relative;
  z-index: 1;
}
.dsh-inkboard-field-label {
  margin-right: 2px;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
}
.dsh-inkboard-swatch {
  width: 20px;
  height: 20px;
  padding: 0;
  border: 1px solid rgba(15, 23, 42, .16);
  border-radius: 50%;
  cursor: pointer;
}
.dsh-inkboard-swatch.is-active {
  box-shadow: 0 0 0 2px var(--dsw-alias-bg-layer-1), 0 0 0 4px var(--dsw-alias-brand-primary);
}
.dsh-inkboard-inspector-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
}
.dsh-inkboard-inspector-size {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
  opacity: .8;
}
.dsh-inkboard-inspector-size-reset {
  padding: 0 2px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-brand-primary);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.dsh-inkboard-inspector-size-reset:hover { text-decoration: underline; }
.dsh-inkboard-inspector-note {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: -6px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  opacity: .75;
}
.dsh-inkboard-refs {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 0 4px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.dsh-inkboard-refs-title {
  padding: 0 2px 4px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  font-weight: 600;
}
.dsh-inkboard-ref {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 6px 6px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.dsh-inkboard-ref:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-inkboard-ref > svg { flex: none; color: var(--dsw-alias-label-secondary); }
.dsh-inkboard-ref-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 1px;
}
.dsh-inkboard-ref-title {
  overflow: hidden;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-inkboard-ref-path {
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  opacity: .8;
}
.dsh-inkboard-inspector-actions {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 4px;
  flex-wrap: wrap;
  padding-top: 8px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.dsh-inkboard-inspector-actions .dsh-inkboard-btn {
  height: 30px;
  padding: 0 8px;
  border-color: transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
}
.dsh-inkboard-inspector-actions .dsh-inkboard-btn:hover {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
.dsh-inkboard-inspector-actions .dsh-inkboard-btn.is-danger { color: var(--dsw-alias-state-error-primary); }
.dsh-inkboard-inspector-actions .dsh-inkboard-btn.is-danger:hover {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent);
  color: var(--dsw-alias-state-error-primary);
}
.dsh-inkboard-edge-summary {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
}
.dsh-inkboard-edge-card {
  padding: 4px 7px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 6px;
  background: var(--dsw-alias-bg-base);
  max-width: 40%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-inkboard-note {
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 1.5;
}
.dsh-inkboard-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 20px;
  color: var(--dsw-alias-label-secondary);
  text-align: center;
  pointer-events: none;
}
.dsh-inkboard-empty-title { color: var(--dsw-alias-label-primary); font-size: 13px; font-weight: 600; }
.dsh-inkboard-empty-hint { max-width: 230px; font-size: 11.5px; line-height: 1.55; }
.dsh-inkboard-connect-hint {
  position: absolute;
  left: 50%;
  top: 10px;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: calc(100% - 20px);
  padding: 5px 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  box-shadow: 0 4px 14px rgba(16, 24, 40, .12);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
}
.dsh-inkboard-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.dsh-inkboard-page {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: visible;
  background: var(--dsw-alias-bg-base);
}
.dsh-inkboard-page > .dsh-inkboard-root {
  flex: 1 1 auto;
  height: auto;
  min-height: 0;
}
.dsh-inkboard-work {
  position: fixed;
  z-index: 30;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-base);
  box-shadow: 0 18px 48px -20px rgba(16, 24, 40, .45);
  overflow: hidden;
}
.dsh-inkboard-work-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
  height: 36px;
  padding: 0 8px 0 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  cursor: grab;
  user-select: none;
  touch-action: none;
}
.dsh-inkboard-work-bar:active { cursor: grabbing; }
.dsh-inkboard-work-title {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 12px;
  font-weight: 650;
}
.dsh-inkboard-work-body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.dsh-inkboard-work-body > .dsh-inkboard-root { flex: 1 1 auto; height: auto; min-height: 0; }
.dsh-inkboard-work-resize {
  position: absolute;
  right: 0;
  bottom: 0;
  z-index: 2;
  width: 16px;
  height: 16px;
  cursor: nwse-resize;
  touch-action: none;
}
.dsh-inkboard-panel-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: inherit;
}
.dsh-inkboard-panel-icon.is-active { color: var(--dsw-alias-brand-primary); }
.dsh-inkboard-menu-backdrop {
  position: absolute;
  inset: 0;
  z-index: 50;
  background: transparent;
}
.dsh-inkboard-menu {
  position: absolute;
  z-index: 51;
  min-width: 182px;
  padding: 4px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-overlay);
  box-shadow: 0 12px 32px rgba(15, 23, 42, .18), 0 2px 6px rgba(15, 23, 42, .08);
}
.dsh-inkboard-menu.is-move { width: 220px; }
.dsh-inkboard-menu-list { max-height: 240px; overflow: auto; }
.dsh-inkboard-menu-empty {
  padding: 6px 9px 8px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.dsh-inkboard-card.is-drop-target {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 3px;
}
.dsh-inkboard-menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 32px;
  padding: 0 9px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
}
.dsh-inkboard-menu-item:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-inkboard-menu-item svg { flex: none; color: var(--dsw-alias-label-secondary); }
.dsh-inkboard-menu-sep {
  height: 1px;
  margin: 4px 6px;
  background: var(--dsw-alias-border-l1);
}
.dsh-inkboard-line-toolbar {
  position: absolute;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 2px;
  max-width: calc(100% - 12px);
  padding: 4px 5px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 9px;
  background: var(--dsw-alias-bg-overlay);
  box-shadow: 0 10px 28px rgba(15, 23, 42, .18), 0 2px 6px rgba(15, 23, 42, .08);
  transform: translate(-50%, -100%);
  flex-wrap: wrap;
}
.dsh-inkboard-line-color {
  width: 15px;
  height: 15px;
  margin: 0 1px;
  padding: 0;
  border: 1px solid rgba(15, 23, 42, .18);
  border-radius: 50%;
  cursor: pointer;
  flex: none;
}
.dsh-inkboard-line-color.is-active {
  box-shadow: 0 0 0 2px var(--dsw-alias-bg-overlay), 0 0 0 3.5px var(--dsw-alias-brand-primary);
}
.dsh-inkboard-line-sep {
  width: 1px;
  height: 16px;
  margin: 0 2px;
  background: var(--dsw-alias-border-l1);
  flex: none;
}
.dsh-inkboard-line-tool {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  flex: none;
}
.dsh-inkboard-line-tool:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dsh-inkboard-line-tool.is-active {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 13%, transparent);
  color: var(--dsw-alias-brand-primary);
}
.dsh-inkboard-line-tool.is-danger { color: var(--dsw-alias-state-error-primary); }
.dsh-inkboard-line-tool.is-danger:hover { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
.dsh-inkboard-line-width-sample {
  display: block;
  width: 14px;
  border-radius: 2px;
  background: currentColor;
}
.dsh-inkboard-home {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--dsw-alias-bg-base);
}
.dsh-inkboard-home-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
  flex: none;
  padding: 18px 22px 14px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.dsh-inkboard-home-heading { min-width: 0; }
.dsh-inkboard-home-title {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--dsw-alias-label-primary);
  font-size: 18px;
  font-weight: 700;
  line-height: 1.3;
}
.dsh-inkboard-home-hint {
  max-width: 540px;
  margin-top: 4px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 1.55;
}
.dsh-inkboard-home-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 18px 22px 28px;
}
.dsh-inkboard-home-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(220px, 100%), 1fr));
  align-content: start;
  gap: 14px;
  max-width: 1180px;
  margin: 0 auto;
}
.dsh-inkboard-home-box {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-height: 168px;
  padding: 14px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
  cursor: pointer;
  transition: border-color .12s ease, box-shadow .12s ease, transform .12s ease;
}
.dsh-inkboard-home-box:hover {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, var(--dsw-alias-border-l1));
  box-shadow: 0 10px 24px -18px rgba(15, 23, 42, .4);
  transform: translateY(-1px);
}
.dsh-inkboard-home-box-head {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--dsw-alias-brand-primary);
}
.dsh-inkboard-home-box-title {
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-inkboard-home-box-meta {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
}
.dsh-inkboard-home-preview {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
  min-height: 0;
  overflow: hidden;
}
.dsh-inkboard-home-preview-empty {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  opacity: .75;
}
.dsh-inkboard-home-mini {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding: 2px 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
}
.dsh-inkboard-home-mini-dot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
  border: 1px solid rgba(15, 23, 42, .12);
}
.dsh-inkboard-home-mini-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-inkboard-home-box-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  opacity: .8;
}
.dsh-inkboard-home-new {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 168px;
  padding: 14px;
  border: 1px dashed var(--dsw-alias-border-l2);
  border-radius: 12px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  transition: border-color .12s ease, color .12s ease, background .12s ease;
}
.dsh-inkboard-home-new:hover {
  border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 5%, transparent);
}
@media (max-width: 560px) {
  .dsh-inkboard-home-head { padding: 14px 14px 12px; }
  .dsh-inkboard-home-scroll { padding: 14px; }
  .dsh-inkboard-home-grid { grid-template-columns: 1fr; }
}
.dsh-inkboard-card.is-box {
  --ib-box-bg: #e8e7e3;
  --ib-box-ink: #1f2328;
  --ib-box-muted: #7a7f85;
  border-color: transparent;
  border-radius: 18px;
  background: var(--ib-box-bg);
  box-shadow: none;
  cursor: pointer;
}
.dsh-inkboard-card.is-box[data-color="gray"] {
  --ib-box-bg: #e8e7e3;
  --ib-box-ink: #1f2328;
  --ib-box-muted: #7a7f85;
}
.dsh-inkboard-card.is-box[data-color="yellow"] {
  --ib-box-bg: #f8efc6;
  --ib-box-ink: #4a3b0a;
  --ib-box-muted: #796724;
}
.dsh-inkboard-card.is-box[data-color="orange"] {
  --ib-box-bg: #f8e1ca;
  --ib-box-ink: #51300f;
  --ib-box-muted: #855a31;
}
.dsh-inkboard-card.is-box[data-color="green"] {
  --ib-box-bg: #daefe1;
  --ib-box-ink: #123d22;
  --ib-box-muted: #3f6e51;
}
.dsh-inkboard-card.is-box[data-color="blue"] {
  --ib-box-bg: #dde9f8;
  --ib-box-ink: #102c4e;
  --ib-box-muted: #3d5f87;
}
.dsh-inkboard-card.is-box[data-color="purple"] {
  --ib-box-bg: #e8e1f7;
  --ib-box-ink: #2f1c55;
  --ib-box-muted: #5e4a84;
}
.dsh-inkboard-card.is-box[data-color="pink"] {
  --ib-box-bg: #f8dfe6;
  --ib-box-ink: #511b2b;
  --ib-box-muted: #864557;
}
body[data-ds-dark-theme] .dsh-inkboard-card.is-box {
  --ib-box-bg: #2b2b28;
  --ib-box-ink: #f1f1ec;
  --ib-box-muted: #a6a69f;
  border-color: transparent;
  background: var(--ib-box-bg);
  box-shadow: none;
}
body[data-ds-dark-theme] .dsh-inkboard-card.is-box[data-color="gray"] {
  --ib-box-bg: #2b2b28;
  --ib-box-ink: #f1f1ec;
  --ib-box-muted: #a6a69f;
}
body[data-ds-dark-theme] .dsh-inkboard-card.is-box[data-color="yellow"] {
  --ib-box-bg: #35311c;
  --ib-box-ink: #f5e8ad;
  --ib-box-muted: #c7ba79;
}
body[data-ds-dark-theme] .dsh-inkboard-card.is-box[data-color="orange"] {
  --ib-box-bg: #38291c;
  --ib-box-ink: #f6d6b5;
  --ib-box-muted: #c99a6c;
}
body[data-ds-dark-theme] .dsh-inkboard-card.is-box[data-color="green"] {
  --ib-box-bg: #203127;
  --ib-box-ink: #c9ecd6;
  --ib-box-muted: #8fbea0;
}
body[data-ds-dark-theme] .dsh-inkboard-card.is-box[data-color="blue"] {
  --ib-box-bg: #1f2c3d;
  --ib-box-ink: #cfe2ff;
  --ib-box-muted: #90b1d8;
}
body[data-ds-dark-theme] .dsh-inkboard-card.is-box[data-color="purple"] {
  --ib-box-bg: #2a2440;
  --ib-box-ink: #e3dbff;
  --ib-box-muted: #b3a2d8;
}
body[data-ds-dark-theme] .dsh-inkboard-card.is-box[data-color="pink"] {
  --ib-box-bg: #362430;
  --ib-box-ink: #ffd9e4;
  --ib-box-muted: #d49aab;
}
.dsh-inkboard-card.is-box .dsh-inkboard-card-content {
  padding: 18px 20px 16px;
  gap: 14px;
}
.dsh-inkboard-card.is-box:hover { box-shadow: 0 8px 22px -16px rgba(15, 23, 42, .4); }
.dsh-inkboard-card.is-box.is-editing .dsh-inkboard-card-content { padding: 18px 20px; }
.dsh-inkboard-card.is-box .dsh-inkboard-inline-editor {
  height: 48px;
  font-size: 20px;
  font-weight: 650;
  line-height: 1.3;
}
.dsh-inkboard-box-head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  flex: none;
  min-width: 0;
  color: var(--ib-box-ink);
}
.dsh-inkboard-box-head > svg { flex: none; margin-top: 2px; }
.dsh-inkboard-box-cover {
  width: 36px;
  height: 48px;
  flex: none;
  border-radius: 4px;
  overflow: hidden;
}
.dsh-inkboard-box-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  box-shadow: 0 1px 3px rgba(15, 23, 42, .18);
}
.dsh-inkboard-card-chapter {
  align-self: flex-start;
  max-width: 100%;
  overflow: hidden;
  padding: 0 6px;
  border-radius: 999px;
  background: rgba(15, 23, 42, .06);
  color: var(--ib-card-muted);
  font-size: 10px;
  line-height: 16px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-inkboard-box-head-copy {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  gap: 2px;
}
.dsh-inkboard-box-title {
  overflow: hidden;
  padding: 0 2px;
  margin-left: -2px;
  border-radius: 6px;
  color: var(--ib-box-ink);
  font-size: 20px;
  font-weight: 700;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: text;
}
.dsh-inkboard-box-title:hover { background: rgba(15, 23, 42, .05); }
.dsh-inkboard-box-title:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dsh-inkboard-box-title-input {
  width: 100%;
  min-width: 0;
  height: 26px;
  padding: 0 2px;
  margin-left: -2px;
  border: none;
  border-radius: 6px;
  outline: none;
  background: transparent;
  color: var(--ib-box-ink);
  font: inherit;
  font-size: 20px;
  font-weight: 700;
  line-height: 1.25;
  caret-color: var(--dsw-alias-brand-primary);
}
.dsh-inkboard-box-title-input::selection {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, transparent);
}
body[data-ds-dark-theme] .dsh-inkboard-box-title:hover { background: rgba(255, 255, 255, .07); }
.dsh-inkboard-box-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--ib-box-muted);
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
}
.dsh-inkboard-box-degree {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: 2px;
}
.dsh-inkboard-box-chips {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-content: start;
  gap: 8px;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}
.dsh-inkboard-box-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 1px solid rgba(15, 23, 42, .08);
  border-radius: 8px;
  background: #fff;
  color: #252a30;
  font-size: 11.5px;
  line-height: 1;
  box-shadow: 0 1px 1px rgba(15, 23, 42, .04);
}
.dsh-inkboard-box-chip > svg { flex: none; opacity: .65; }
.dsh-inkboard-box-chip-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-inkboard-box-chip.is-more {
  justify-content: center;
  border-style: dashed;
  background: transparent;
  color: var(--ib-box-muted);
  box-shadow: none;
}
.dsh-inkboard-box-chip[data-color="yellow"] { background: #f8e7a3; border-color: #ead57c; }
.dsh-inkboard-box-chip[data-color="orange"] { background: #f8d8b4; border-color: #edc194; }
.dsh-inkboard-box-chip[data-color="green"] { background: #cfe8d8; border-color: #b3d7c0; }
.dsh-inkboard-box-chip[data-color="blue"] { background: #d7e5fa; border-color: #b8cee9; }
.dsh-inkboard-box-chip[data-color="purple"] { background: #e3dcf7; border-color: #c9bce8; }
.dsh-inkboard-box-chip[data-color="pink"] { background: #f6cdd7; border-color: #e8b2c0; }
.dsh-inkboard-box-chip[data-color="gray"] { background: #e5e7ea; border-color: #d2d6da; }
body[data-ds-dark-theme] .dsh-inkboard-box-chip {
  border-color: rgba(255, 255, 255, .08);
  background: #3a3a36;
  color: #f0f0ea;
}
body[data-ds-dark-theme] .dsh-inkboard-box-chip[data-color="yellow"] { background: #3a351b; border-color: #5d5428; color: #f5e8ad; }
body[data-ds-dark-theme] .dsh-inkboard-box-chip[data-color="orange"] { background: #3c2a1b; border-color: #62452c; color: #f6d6b5; }
body[data-ds-dark-theme] .dsh-inkboard-box-chip[data-color="green"] { background: #1d3226; border-color: #355843; color: #c9ecd6; }
body[data-ds-dark-theme] .dsh-inkboard-box-chip[data-color="blue"] { background: #1c2b3e; border-color: #345174; color: #cfe2ff; }
body[data-ds-dark-theme] .dsh-inkboard-box-chip[data-color="purple"] { background: #2a2340; border-color: #4b3d6f; color: #e3dbff; }
body[data-ds-dark-theme] .dsh-inkboard-box-chip[data-color="pink"] { background: #392430; border-color: #5c3949; color: #ffd9e4; }
body[data-ds-dark-theme] .dsh-inkboard-box-chip[data-color="gray"] { background: #2a2e33; border-color: #424950; color: #e1e6ec; }
.dsh-inkboard-box-empty {
  grid-column: 1 / -1;
  padding: 8px 0;
  color: var(--ib-box-muted);
  font-size: 11.5px;
  opacity: .85;
}
.dsh-inkboard-assistant {
  position: absolute;
  top: 12px;
  right: 14px;
  bottom: 14px;
  z-index: 60;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: flex-end;
  max-width: calc(100% - 28px);
  pointer-events: none;
  touch-action: auto;
  cursor: default;
}
.dsh-inkboard-assistant > * { pointer-events: auto; }
.dsh-inkboard-assistant-toggle {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 8px 14px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  box-shadow: 0 8px 24px -14px rgba(15, 23, 42, .35);
  cursor: pointer;
}
.dsh-inkboard-assistant-toggle:hover {
  border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-brand-primary);
}
.dsh-inkboard-assistant-panel {
  display: flex;
  flex-direction: column;
  gap: 9px;
  width: 370px;
  max-width: 100%;
  max-height: min(70vh, 540px, 100%);
  overflow: auto;
  padding: 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  background: var(--dsw-alias-bg-overlay);
  box-shadow: 0 22px 60px -24px rgba(15, 23, 42, .5);
  touch-action: pan-y;
}
.dsh-inkboard-assistant-head {
  display: flex;
  align-items: flex-start;
  gap: 9px;
}
.dsh-inkboard-assistant-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
  color: var(--dsw-alias-brand-primary);
}
.dsh-inkboard-assistant-head-copy { flex: 1 1 auto; min-width: 0; }
.dsh-inkboard-assistant-title {
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-weight: 650;
}
.dsh-inkboard-assistant-sub {
  margin-top: 2px;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
}
.dsh-inkboard-assistant-status {
  padding: 8px 10px;
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-size: 11.5px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.dsh-inkboard-assistant-status.is-busy { color: var(--dsw-alias-label-secondary); }
.dsh-inkboard-assistant-status.is-error { color: var(--dsw-alias-state-error-primary); }
.dsh-inkboard-assistant-speech {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
}
.dsh-inkboard-assistant-speech.is-ready { color: var(--dsw-alias-state-success-primary); }
.dsh-inkboard-assistant-speech.is-muted { color: var(--dsw-alias-label-secondary); }
.dsh-inkboard-assistant-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-state-success-primary);
}
.dsh-inkboard-assistant-download {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dsh-inkboard-assistant-download-head {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
}
.dsh-inkboard-assistant-bar {
  height: 5px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-inkboard-assistant-bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--dsw-alias-brand-primary);
  transition: width .3s ease;
}
.dsh-inkboard-assistant-setup {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 9px;
  border: 1px dashed var(--dsw-alias-border-l1);
  border-radius: 9px;
}
.dsh-inkboard-assistant-setup-hint {
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  line-height: 1.5;
}
.dsh-inkboard-assistant-error {
  color: var(--dsw-alias-state-error-primary);
  font-size: 10.5px;
  line-height: 1.45;
}
.dsh-inkboard-assistant-recording {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 5px 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent);
  color: var(--dsw-alias-state-error-primary);
  font-size: 10.5px;
}
.dsh-inkboard-assistant-rec-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dsw-alias-state-error-primary);
  animation: dsh-inkboard-rec 1.1s ease-in-out infinite;
}
.dsh-inkboard-assistant-rec-hint { opacity: .75; }
@keyframes dsh-inkboard-rec { 0%, 100% { opacity: 1 } 50% { opacity: .25 } }
.dsh-inkboard-assistant-input-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.dsh-inkboard-assistant-input {
  flex: 1 1 auto;
  min-width: 0;
  height: 34px;
  padding: 0 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  outline: none;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 11.5px;
  user-select: text;
}
.dsh-inkboard-assistant-input:focus { border-color: var(--dsw-alias-brand-primary); }
.dsh-inkboard-assistant-mic,
.dsh-inkboard-assistant-send {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  flex: none;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.dsh-inkboard-assistant-mic:hover,
.dsh-inkboard-assistant-send:hover { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.dsh-inkboard-assistant-mic.is-recording {
  border-color: var(--dsw-alias-state-error-primary);
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent);
}
.dsh-inkboard-assistant-send {
  background: var(--dsw-alias-brand-primary);
  border-color: var(--dsw-alias-brand-primary);
  color: #fff;
}
.dsh-inkboard-assistant-send:hover { color: #fff; }
.dsh-inkboard-assistant-mic:disabled,
.dsh-inkboard-assistant-send:disabled {
  opacity: .4;
  cursor: not-allowed;
}
.dsh-inkboard-assistant-hints {
  color: var(--dsw-alias-label-secondary);
  font-size: 10px;
  line-height: 1.45;
}
.dsh-inkboard-assistant-foot {
  display: flex;
  justify-content: flex-end;
  min-height: 20px;
}
.dsh-inkboard-assistant-foot-hint {
  color: var(--dsw-alias-label-secondary);
  font-size: 9.5px;
  opacity: .85;
}
.dsh-inkboard-assistant-undo {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-brand-primary);
  font: inherit;
  font-size: 10.5px;
  cursor: pointer;
}
.dsh-inkboard-assistant-undo:hover { background: var(--dsw-alias-bg-layer-2); }
@container (max-width: 900px) {
  .dsh-inkboard-root.has-detail .dsh-inkboard-assistant { display: none; }
}
@container (max-width: 700px) {
  .dsh-inkboard-inspector {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: min(420px, calc(100% - 16px));
    height: 100%;
    flex: none;
    z-index: 55;
    border-left: 1px solid var(--dsw-alias-border-l1);
    border-radius: 12px 0 0 12px;
    box-shadow: -18px 0 50px -32px rgba(15, 23, 42, .45);
  }
  .dsh-inkboard-root.has-detail .dsh-inkboard-assistant { display: none; }
}
@container (max-width: 560px) {
  .dsh-inkboard-title-ancestors,
  .dsh-inkboard-title-crumb-sep { display: none; }
}
@container (max-width: 430px) {
  .dsh-inkboard-assistant { right: 10px; bottom: 10px; max-width: calc(100% - 20px); }
  .dsh-inkboard-assistant-panel { width: 340px; max-height: min(62vh, 480px); }
  .dsh-inkboard-assistant-toggle span { display: none; }
  .dsh-inkboard-assistant-toggle { padding: 8px; }
}
.dsh-inkboard-changelog-drawer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 70;
  display: flex;
  flex-direction: column;
  width: min(460px, calc(100% - 16px));
  overflow: hidden;
  border-left: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  box-shadow: -24px 0 56px -36px rgba(15, 23, 42, .48);
  opacity: 0;
  visibility: hidden;
  transform: translateX(calc(100% + 24px));
  transition: transform .28s cubic-bezier(.22, 1, .36, 1), opacity .18s ease, visibility 0s linear .28s;
  will-change: transform;
}
.dsh-inkboard-changelog-drawer.is-open {
  opacity: 1;
  visibility: visible;
  transform: translateX(0);
  transition: transform .28s cubic-bezier(.22, 1, .36, 1), opacity .18s ease, visibility 0s;
}
.dsh-inkboard-changelog-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px 12px;
  flex: none;
}
.dsh-inkboard-changelog-heading {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
}
.dsh-inkboard-changelog-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
  color: var(--dsw-alias-brand-primary);
}
.dsh-inkboard-changelog-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  color: var(--dsw-alias-label-primary);
  font-size: 16px;
  font-weight: 700;
}
.dsh-inkboard-changelog-current,
.dsh-inkboard-changelog-version {
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  letter-spacing: .01em;
}
.dsh-inkboard-changelog-current {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.dsh-inkboard-changelog-version {
  color: var(--dsw-alias-label-primary);
  font-size: 11px;
}
.dsh-inkboard-changelog-subtitle {
  margin-top: 2px;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
}
.dsh-inkboard-changelog-tabs {
  display: flex;
  gap: 6px;
  padding: 0 20px 12px;
  flex: none;
}
.dsh-inkboard-changelog-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: 1 1 0;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}
.dsh-inkboard-changelog-tab:hover {
  color: var(--dsw-alias-label-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, var(--dsw-alias-border-l1));
}
.dsh-inkboard-changelog-tab.is-active {
  color: var(--dsw-alias-brand-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, transparent);
  font-weight: 600;
}
.dsh-inkboard-changelog-tab-count {
  min-width: 16px;
  height: 16px;
  padding: 0 5px;
  box-sizing: border-box;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 9.5px;
  line-height: 16px;
  text-align: center;
}
.dsh-inkboard-changelog-tab.is-active .dsh-inkboard-changelog-tab-count {
  background: var(--dsw-alias-brand-primary);
  color: #fff;
}
.dsh-inkboard-changelog-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 14px 20px 20px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.dsh-inkboard-changelog-intro {
  margin: 0 0 16px;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  line-height: 1.55;
}
.dsh-inkboard-changelog-timeline {
  display: flex;
  flex-direction: column;
  margin-left: 3px;
  animation: dsh-inkboard-changelog-fade .18s ease both;
}
@keyframes dsh-inkboard-changelog-fade {
  from { opacity: 0; transform: translateY(3px); }
  to { opacity: 1; transform: translateY(0); }
}
.dsh-inkboard-changelog-entry {
  position: relative;
  padding: 0 0 22px 20px;
  border-left: 1px solid var(--dsw-alias-border-l1);
}
.dsh-inkboard-changelog-entry:last-child {
  padding-bottom: 4px;
  border-left-color: transparent;
}
.dsh-inkboard-changelog-entry::before {
  content: '';
  position: absolute;
  left: -4px;
  top: 6px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dsw-alias-brand-primary);
  box-shadow: 0 0 0 3px var(--dsw-alias-bg-base);
}
.dsh-inkboard-changelog-entry.is-planned::before {
  background: var(--dsw-alias-label-secondary);
}
.dsh-inkboard-changelog-entry.is-planned { border-left-style: dashed; }
.dsh-inkboard-changelog-entry-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dsh-inkboard-changelog-date {
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}
.dsh-inkboard-changelog-kind {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 650;
}
.dsh-inkboard-changelog-kind.is-feature { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); color: var(--dsw-alias-brand-primary); }
.dsh-inkboard-changelog-kind.is-experience { background: color-mix(in srgb, #8a6a2f 14%, transparent); color: #8a6a2f; }
.dsh-inkboard-changelog-kind.is-fix { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); color: var(--dsw-alias-state-error-primary); }
.dsh-inkboard-changelog-kind.is-data { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, transparent); color: var(--dsw-alias-state-success-primary); }
.dsh-inkboard-changelog-state {
  padding: 1px 7px;
  border: 1px solid transparent;
  border-radius: 999px;
  font-size: 9.5px;
  line-height: 1.5;
}
.dsh-inkboard-changelog-entry.is-done .dsh-inkboard-changelog-state {
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, transparent);
}
.dsh-inkboard-changelog-entry.is-planned .dsh-inkboard-changelog-state {
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
  border-color: var(--dsw-alias-border-l1);
}
.dsh-inkboard-changelog-entry-title {
  margin: 4px 0 5px;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 650;
}
.dsh-inkboard-changelog-entry-note {
  margin: 0 0 6px;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
}
.dsh-inkboard-changelog-items {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.dsh-inkboard-changelog-items li {
  display: flex;
  gap: 8px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  line-height: 1.6;
}
.dsh-inkboard-changelog-items strong {
  flex: none;
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
}
.dsh-inkboard-changelog-items span { min-width: 0; }
.dsh-inkboard-changelog-empty {
  padding: 24px 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  text-align: center;
}
.dsh-inkboard-changelog-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 20px 14px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  flex: none;
}
.dsh-inkboard-changelog-foot-hint {
  color: var(--dsw-alias-label-secondary);
  font-size: 10px;
  line-height: 1.4;
}
@container (max-width: 600px) {
  .dsh-inkboard-changelog-drawer { width: calc(100% - 8px); }
  .dsh-inkboard-changelog-head { padding: 14px 14px 10px; }
  .dsh-inkboard-changelog-tabs { padding: 0 14px 10px; }
  .dsh-inkboard-changelog-body { padding: 12px 14px 16px; }
  .dsh-inkboard-changelog-foot { padding: 8px 14px 12px; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-inkboard-changelog-drawer,
  .dsh-inkboard-changelog-drawer.is-open,
  .dsh-inkboard-changelog-timeline { transition: none; animation: none; }
}
.dsh-inkboard-import-overlay {
  position: absolute;
  inset: 0;
  z-index: 90;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  overflow: hidden;
  background: rgba(15, 23, 42, .28);
  backdrop-filter: blur(8px);
}
.dsh-inkboard-import-dialog.is-sources {
  width: min(720px, calc(100vw - 48px));
  max-height: min(86vh, 640px);
  border: 0;
  border-radius: 22px;
  background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 94%, white);
  box-shadow: 0 28px 80px rgba(0, 0, 0, .16), 0 1px 0 rgba(255, 255, 255, .6) inset;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif;
}
.dsh-inkboard-import-dialog.is-sources.is-wide {
  width: min(1080px, calc(100% - 8px));
  height: min(840px, calc(100% - 8px));
  max-height: calc(100% - 8px);
}
.dsh-inkboard-import-dialog.is-sources .dsh-inkboard-import-head {
  flex-direction: column;
  align-items: stretch;
  gap: 0;
  padding: 16px 20px 8px;
}
.dsh-inkboard-import-dialog.is-sources .dsh-inkboard-import-body {
  padding: 6px 20px 8px;
  border: 0;
}
.dsh-inkboard-import-dialog.is-sources .dsh-inkboard-import-foot {
  padding: 12px 20px 16px;
}
.dsh-inkboard-import-dialog.is-sources .dsh-inkboard-import-count {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-inkboard-shelf-toolbar .dsh-inkboard-btn,
.dsh-inkboard-import-dialog.is-sources .dsh-inkboard-btn.is-primary {
  height: 32px;
  border: 0;
  border-radius: 10px;
}
.dsh-inkboard-shelf-toolbar .dsh-inkboard-btn { background: var(--dsw-alias-bg-layer-2); }
.dsh-inkboard-import-dialog.is-sources .dsh-inkboard-import-title {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 17px;
  font-weight: 650;
  letter-spacing: -0.02em;
}
.dsh-inkboard-import-title .dsh-inkboard-source-logo,
.dsh-inkboard-import-title svg {
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: 8px;
}
.dsh-inkboard-import-dialog.is-sources .dsh-inkboard-import-hint {
  font-size: 13px;
  line-height: 1.4;
}
.dsh-inkboard-source-nav {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  width: 100%;
  gap: 8px;
}
.dsh-inkboard-source-nav .dsh-inkboard-import-head-copy { text-align: center; }
.dsh-inkboard-source-nav .dsh-inkboard-icon-btn { justify-self: end; }
.dsh-inkboard-source-statusline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.dsh-inkboard-source-back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  height: 28px;
  padding: 0 8px 0 4px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.dsh-inkboard-source-back:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dsh-inkboard-source-launcher {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(118px, 1fr));
  gap: 14px;
  padding: 8px 4px 4px;
}
.dsh-inkboard-source-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 22px 12px 18px;
  border: 0;
  border-radius: 18px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 72%, transparent);
  color: inherit;
  text-align: center;
  cursor: pointer;
}
.dsh-inkboard-source-tile:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-inkboard-source-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 16px;
  color: white;
  font-size: 20px;
  font-weight: 650;
  letter-spacing: -0.03em;
  box-shadow: 0 8px 16px rgba(0, 0, 0, .12);
}
.dsh-inkboard-source-mark.is-logo {
  background: transparent;
  overflow: hidden;
  box-shadow: 0 8px 16px rgba(0, 0, 0, .12);
}
.dsh-inkboard-source-mark.is-logo svg,
.dsh-inkboard-source-logo {
  display: block;
  width: 56px;
  height: 56px;
  border-radius: 16px;
}
.dsh-inkboard-source-mark.is-files { background: #8a8478; }
.dsh-inkboard-source-mark.is-mcp { background: #3b6fd8; font-size: 14px; }
.dsh-inkboard-source-tile-name {
  width: 100%;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-inkboard-source-tile-status {
  max-width: 100%;
  overflow: hidden;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-inkboard-shelf-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.dsh-inkboard-shelf-toolbar .dsh-inkboard-input {
  flex: 1 1 auto;
  min-width: 0;
  height: 36px;
  border: 0;
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-inkboard-shelf-filters { display: flex; gap: 8px; flex: none; flex-wrap: wrap; }
.dsh-inkboard-filter-chip.is-on { background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-overlay, #fff); }
.dsh-inkboard-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  cursor: pointer;
}
.dsh-inkboard-import-dialog.is-wide .dsh-inkboard-import-body.is-sources {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
}
.dsh-inkboard-source-stage {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
}
.dsh-inkboard-source-stage.is-plain { justify-content: flex-start; padding-top: 8px; }
.dsh-inkboard-import-dialog.is-wide .dsh-inkboard-source-block.is-shelf {
  flex: 1 1 auto;
  min-height: 0;
}
.dsh-inkboard-import-dialog.is-wide .dsh-inkboard-source-books {
  flex: 1 1 auto;
  max-height: none;
  min-height: 0;
}
.dsh-inkboard-import-body.is-sources { display: flex; flex-direction: column; gap: 10px; overflow-y: auto; }
.dsh-inkboard-source {
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 11px;
  background: var(--dsw-alias-bg-base);
  overflow: hidden;
}
.dsh-inkboard-source.is-open { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 38%, var(--dsw-alias-border-l1)); }
.dsh-inkboard-source-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 12px;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  text-align: left;
  cursor: pointer;
}
.dsh-inkboard-source-name { font-size: 13px; font-weight: 650; }
.dsh-inkboard-source-badge {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  white-space: nowrap;
}
.dsh-inkboard-source-badge.is-on {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 16%, transparent);
  color: var(--dsw-alias-state-success-primary);
}
.dsh-inkboard-source-head svg { margin-left: auto; color: var(--dsw-alias-label-secondary); transition: transform .16s ease; }
.dsh-inkboard-source.is-open .dsh-inkboard-source-head svg { transform: rotate(90deg); }
.dsh-inkboard-source-body { padding: 0 12px 12px; border-top: 1px solid var(--dsw-alias-border-l1); }
.dsh-inkboard-source-blocks { display: flex; flex-direction: column; gap: 12px; padding-top: 10px; }
.dsh-inkboard-source-block { display: flex; flex-direction: column; gap: 6px; }
.dsh-inkboard-source-label { font-size: 11px; font-weight: 650; color: var(--dsw-alias-label-secondary); }
.dsh-inkboard-source-hint { font-size: 11px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.dsh-inkboard-source-ok { font-size: 11px; color: var(--dsw-alias-state-success-primary); }
.dsh-inkboard-source-error { margin-top: 8px; font-size: 11px; color: var(--dsw-alias-state-error-primary); }
.dsh-inkboard-source-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.dsh-inkboard-source-row.is-between { justify-content: space-between; }
.dsh-inkboard-note-list {
  display: flex; flex-direction: column; gap: 6px;
  max-height: min(48vh, 520px); overflow-y: auto; padding: 4px 2px 12px;
}
.dsh-inkboard-note-row {
  display: flex; align-items: flex-start; gap: 10px; width: 100%;
  padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1); color: inherit; text-align: left; cursor: pointer;
}
.dsh-inkboard-note-row.is-picked { box-shadow: inset 0 0 0 2px var(--dsw-alias-brand-primary); }
.dsh-inkboard-note-check {
  flex: none; width: 18px; height: 18px; margin-top: 1px; border-radius: 5px;
  border: 1px solid var(--dsw-alias-border-l1); text-align: center; line-height: 16px; font-size: 12px;
}
.dsh-inkboard-note-row.is-picked .dsh-inkboard-note-check { background: var(--dsw-alias-brand-primary); color: #fff; border-color: transparent; }
.dsh-inkboard-note-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 auto; }
.dsh-inkboard-note-title { font-size: 13px; line-height: 1.35; }
.dsh-inkboard-note-excerpt {
  color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.35;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.dsh-inkboard-note-kind {
  flex: none; font-size: 11px; line-height: 1.4; padding: 1px 6px; border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary);
}
.dsh-inkboard-note-kind.is-audio { background: #fde8e8; color: #9b1c1c; }
.dsh-inkboard-note-box {
  display: inline-flex; align-items: center; gap: 6px;
  color: var(--dsw-alias-label-secondary); font-size: 12px;
}
.dsh-inkboard-import-actions .dsh-inkboard-note-box .dsh-inkboard-select { max-width: 160px; height: 32px; }
.dsh-inkboard-source-row .dsh-inkboard-input { flex: 1 1 auto; min-width: 0; }
.dsh-inkboard-paste {
  width: 100%; min-height: 92px; resize: vertical; padding: 8px 10px;
  font: inherit; line-height: 1.45;
}
.dsh-inkboard-source-key { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; color: var(--dsw-alias-label-primary); }
.dsh-inkboard-source-link { font-size: 11px; color: var(--dsw-alias-brand-primary); text-decoration: none; }
.dsh-inkboard-source-link:hover { text-decoration: underline; }
.dsh-inkboard-source-check { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--dsw-alias-label-primary); }
.dsh-inkboard-code {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
}
.dsh-inkboard-code code { flex: 1 1 auto; min-width: 0; overflow-x: auto; white-space: nowrap; }
.dsh-inkboard-source-actions { display: inline-flex; align-items: center; gap: 4px; }
.dsh-inkboard-source-setup { display: flex; flex-direction: column; gap: 12px; padding: 10px 10px 10px;
  border: 1px dashed var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); }
.dsh-inkboard-source-row.is-end { justify-content: flex-end; }
.dsh-inkboard-source-preview {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 10px;
  border-radius: 9px;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, transparent);
}
.dsh-inkboard-source-preview-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  font-size: 11.5px;
}
.dsh-inkboard-source-preview-line span:last-child { color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.dsh-inkboard-source-books {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
  gap: 22px 16px;
  max-height: min(48vh, 520px);
  overflow-y: auto;
  padding: 6px 4px 16px;
}
.dsh-inkboard-shelf-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.dsh-inkboard-shelf-card.is-picked .dsh-inkboard-shelf-cover {
  box-shadow: 0 0 0 3px var(--dsw-alias-brand-primary), 0 10px 24px rgba(0, 0, 0, .14);
}
.dsh-inkboard-shelf-cover {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 3 / 4;
  overflow: hidden;
  border-radius: 8px;
  background: #eceae6;
  box-shadow: 0 10px 24px rgba(0, 0, 0, .12);
}
.dsh-inkboard-shelf-cover img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.dsh-inkboard-shelf-letter { font-size: 22px; font-weight: 700; color: rgba(15, 23, 42, .35); }
.dsh-inkboard-shelf-badge,
.dsh-inkboard-shelf-check {
  position: absolute;
  z-index: 1;
  border-radius: 999px;
  font-size: 10px;
  line-height: 16px;
}
.dsh-inkboard-shelf-badge { left: 6px; bottom: 6px; padding: 0 6px; background: rgba(15, 23, 42, .72); color: white; }
.dsh-inkboard-shelf-check {
  top: 6px; right: 6px; width: 18px; height: 18px; background: var(--dsw-alias-brand-primary); color: white; text-align: center;
}
.dsh-inkboard-shelf-title {
  display: -webkit-box;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.35;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.dsh-inkboard-shelf-meta {
  overflow: hidden;
  font-size: 11px;
  line-height: 1.3;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-inkboard-book {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 7px;
  cursor: pointer;
}
.dsh-inkboard-book.is-picked { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); }
.dsh-inkboard-book input { margin-top: 2px; flex: none; }
.dsh-inkboard-book-copy { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.dsh-inkboard-book-copy strong { font-size: 12px; font-weight: 600; }
.dsh-inkboard-book-copy span { font-size: 10.5px; color: var(--dsw-alias-label-secondary); }

.dsh-inkboard-import-dialog {
  display: flex;
  flex-direction: column;
  width: min(580px, 100%);
  max-height: min(82%, 680px);
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  background: var(--dsw-alias-bg-overlay);
  box-shadow: 0 24px 64px rgba(15, 23, 42, .28);
}
.dsh-inkboard-import-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 16px 10px;
  flex: none;
}
.dsh-inkboard-import-head-copy { min-width: 0; }
.dsh-inkboard-import-title {
  color: var(--dsw-alias-label-primary);
  font-size: 16px;
  font-weight: 700;
}
.dsh-inkboard-import-hint {
  margin-top: 4px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  line-height: 1.5;
}
.dsh-inkboard-import-search { padding: 0 16px 8px; flex: none; }
.dsh-inkboard-import-dialog.is-search { width: min(560px, calc(100vw - 32px)); }
.dsh-inkboard-import-dialog.is-search .dsh-inkboard-import-head { gap: 8px; }
.dsh-inkboard-import-dialog.is-search .dsh-inkboard-input { flex: 1 1 auto; }
.dsh-inkboard-search-list { max-height: min(420px, 52vh); overflow: auto; padding: 4px 8px 8px; }
.dsh-inkboard-search-empty { padding: 18px 10px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.dsh-inkboard-search-hit { display: flex; align-items: flex-start; gap: 8px; padding: 4px 6px; border-radius: 8px; }
.dsh-inkboard-search-hit:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-inkboard-search-hit input { margin-top: 8px; }
.dsh-inkboard-search-open { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 4px 2px; border: none; background: transparent; text-align: left; cursor: pointer; }
.dsh-inkboard-search-title { max-width: 100%; font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-inkboard-search-snippet, .dsh-inkboard-search-path { max-width: 100%; font-size: 11px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-inkboard-import-tools {
  display: flex;
  gap: 6px;
  padding: 0 16px 8px;
  flex: none;
}
.dsh-inkboard-import-body {
  flex: 1 1 auto;
  min-height: 120px;
  overflow: auto;
  border-top: 1px solid var(--dsw-alias-border-l1);
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.dsh-inkboard-import-list { display: flex; flex-direction: column; }
.dsh-inkboard-import-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  cursor: pointer;
}
.dsh-inkboard-import-row:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-inkboard-import-row input[type="checkbox"] {
  flex: none;
  width: 15px;
  height: 15px;
  accent-color: var(--dsw-alias-brand-primary);
}
.dsh-inkboard-import-row-main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  gap: 2px;
}
.dsh-inkboard-import-row-title {
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-inkboard-import-row-meta {
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
}
.dsh-inkboard-import-row-date {
  flex: none;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
}
.dsh-inkboard-import-message {
  padding: 28px 16px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
}
.dsh-inkboard-import-message.is-error { color: var(--dsw-alias-state-error-primary); }
.dsh-inkboard-import-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 16px 12px;
  flex: none;
}
.dsh-inkboard-import-count {
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
}
.dsh-inkboard-import-actions { display: flex; gap: 6px; }
.dsh-inkboard-btn:disabled { opacity: .45; cursor: not-allowed; }
.dsh-inkboard-notice {
  position: absolute;
  left: 50%;
  bottom: 22px;
  z-index: 95;
  max-width: calc(100% - 32px);
  padding: 8px 14px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  font-size: 11.5px;
  box-shadow: 0 10px 28px rgba(15, 23, 42, .18);
  transform: translateX(-50%);
  pointer-events: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
@container (max-width: 520px) {
  .dsh-inkboard-btn-label { display: none; }
  .dsh-inkboard-status-label { display: none; }
  .dsh-inkboard-present-label { display: inline; }
}
.dsh-inkboard-tab-title {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}
.dsh-inkboard-tab-title-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-inkboard-header-entry {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 8px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.dsh-inkboard-header-entry:hover {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
@media (max-width: 760px) {
  .dsh-inkboard-header-entry-label { display: none; }
  .dsh-inkboard-header-entry { width: 28px; padding: 0; justify-content: center; }
}
@media (max-width: 430px) {
  .dsh-inkboard-status-label { display: none; }
  .dsh-inkboard-select { max-width: 78px; }
}
`

    const module = {
      inject: ['slots', 'locale', 'layout', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)

        ctx.effect(() => ctx.locale.register(NS, DICTS), 'inkboard: dictionaries')

        ctx.effect(() => {
          const style = document.createElement('style')
          style.dataset.dshInkboard = 'styles'
          style.textContent = CSS
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'inkboard: styles')

        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: TAB_ID,
          kind: KIND,
          priority: 'extension',
          title: () => t('title'),
          guide: [{
            id: 'open',
            order: 18,
            title: () => t('entry'),
            description: () => t('entryDescription'),
            icon: IconBoard,
          }],
        }), 'inkboard: tab type')

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
          locale: NS,
        }, (props) => h(WhiteboardTab, { ...props, t: props.t || t }))), 'inkboard: tab body')

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab.title',
          key: TAB_ID,
          locale: NS,
        }, (props) => h(TabTitle, { ...props, t: props.t || t }))), 'inkboard: tab title')

        const open = () => { ctx.sidebarRight.openTab(KIND) }
        ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'inkboard',
          order: 20,
          locale: NS,
        }, (props) => h(HeaderEntry, { ...props, t: props.t || t, onOpen: open }))), 'inkboard: header entry')

        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 35,
          locale: NS,
          label: () => t('entry'),
        }, PanelIcon)), 'inkboard: sidebar entry')

        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, (props) => h(MainPage, {
          ...props,
          t: props.t || t,
          onEnterWork: (picture) => {
            if (picture === null || picture === undefined) return
            const mounted = picture === workBus.picture || mountWorkPicture(picture, t, () => {
              workBus.set(false)
              try { ctx.layout.selectPanel(PANEL_ID) } catch (_) {}
            })
            if (!mounted) {
              showWorkNote(t('workBlocked'))
              return
            }
            workBus.set(true)
            try { ctx.layout.selectPanel(null) } catch (_) {}
          },
        }))), 'inkboard: main page')

        ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'inkboard-work',
          order: 40,
          locale: NS,
        }, () => h(WorkWindow, {
          t,
          panelInfo: ctx.layout.panelInfo,
          onReturn: () => {
            try { ctx.layout.selectPanel(PANEL_ID) } catch (_) {}
          },
        }))), 'inkboard: work window')

        ctx.effect(() => () => {
          try {
            if (ctx.layout.panelInfo.getSnapshot().activePanelId === PANEL_ID) ctx.layout.selectPanel(null)
          } catch (_) {
            // Layout may already be disposed with the frame.
          }
        }, 'inkboard: leave main panel')

        ctx.effect(() => () => {
          for (const tab of ctx.sidebarRight.openTabs.getSnapshot()) {
            if (tab.kind !== KIND) continue
            try {
              ctx.sidebarRight.closeIn(tab.sessionId, tab.tabId)
            } catch (_) {
              // Teardown can race the Sidebar's own disposal; leave it to the seat.
            }
          }
        }, 'inkboard: close tabs on unload')
      },
    }

    const testHooks = globalThis.__inkboardTestHooks
    if (testHooks !== null && typeof testHooks === 'object') {
      testHooks.normalizeDoc = normalizeDoc
      testHooks.pickStoredDoc = pickStoredDoc
      testHooks.cardUses = cardUses
      testHooks.findReusableCards = findReusableCards
      testHooks.snapDrag = snapDrag
      testHooks.strokeAtPoint = strokeAtPoint
    }
    return module
  },
})
