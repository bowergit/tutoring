// Small motion for the Bower Maths pages. The pages read fine without it.
(function () {
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var header = document.querySelector('.site-header');
  var steps = document.querySelector('.steps');
  var items = steps ? Array.prototype.slice.call(steps.children) : [];
  var queued = false;

  function onScroll() {
    queued = false;
    if (header) header.classList.toggle('stuck', scrollY > 12);
    if (!steps) return;
    if (calm) { items.forEach(function (li) { li.classList.add('on'); }); return; }
    // The line fills to 62% of the way down the window; steps light as it reaches them.
    var box = steps.getBoundingClientRect(), mark = innerHeight * 0.62;
    var run = box.height - 24 - 90;
    steps.style.setProperty('--p', Math.max(0, Math.min(1, (mark - box.top - 24) / run)));
    items.forEach(function (li) {
      li.classList.toggle('on', li.getBoundingClientRect().top + 24 <= mark);
    });
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(onScroll); } }
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  onScroll();

  // Things that play once when they come into view
  var once = document.querySelectorAll('.pop, .check-list li, .stats strong');
  function show(el) {
    el.classList.add('in');
    if (el.tagName === 'STRONG' && !calm) count(el);
  }
  if ('IntersectionObserver' in window) {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { seen.unobserve(e.target); show(e.target); }
      });
    }, { rootMargin: '0px 0px -12% 0px' });
    once.forEach(function (el) { seen.observe(el); });
  } else {
    once.forEach(function (el) { el.classList.add('in'); });
  }

  function count(el) {
    var full = el.textContent, m = full.match(/^(\D*)(\d+)(\D*)$/);
    if (!m) return;
    var start = performance.now(), end = +m[2];
    (function tick(now) {
      var t = Math.min(1, Math.max(0, (now - start) / 900)), e = 1 - Math.pow(1 - t, 4);
      el.textContent = t < 1 ? m[1] + Math.round(end * e) + m[3] : full;
      if (t < 1) requestAnimationFrame(tick);
    })(start);
  }

  // The hero squares lean a few pixels with the mouse
  var stage = document.querySelector('.stage');
  if (stage && !calm && matchMedia('(hover: hover)').matches) {
    document.querySelector('.hero').addEventListener('pointermove', function (e) {
      stage.style.setProperty('--mx', (e.clientX / innerWidth - 0.5) * 2);
      stage.style.setProperty('--my', (e.clientY / innerHeight - 0.5) * 2);
    });
  }

  // Questions glide open and shut
  document.querySelectorAll('.faq-item').forEach(function (d) {
    var head = d.querySelector('summary'), move = null;
    head.addEventListener('click', function (e) {
      if (calm || !d.animate) return;
      e.preventDefault();
      var opening = !d.open || d.classList.contains('closing');
      var from = d.offsetHeight;
      if (move) move.cancel();
      d.classList.toggle('closing', !opening);
      d.open = true;
      var to = opening ? d.offsetHeight : head.offsetHeight + (d.offsetHeight - d.clientHeight);
      move = d.animate({ height: [from + 'px', to + 'px'] }, { duration: 380, easing: 'cubic-bezier(.16,1,.3,1)' });
      move.onfinish = function () {
        move = null;
        if (!opening) { d.open = false; d.classList.remove('closing'); }
      };
    });
  });
})();
