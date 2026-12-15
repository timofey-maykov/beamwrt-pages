
			(function() {
				var root = document.documentElement, pref = 'auto', mq = window.matchMedia('(prefers-color-scheme: dark)');
				try { pref = localStorage.getItem('nimbus-theme') || 'auto'; } catch (e) {}
				function apply() {
					var dark = pref === 'dark' || pref === 'oled' || (pref === 'auto' && mq.matches);
					root.setAttribute('data-darkmode', dark ? 'true' : 'false');
					root.setAttribute('data-theme-pref', pref);
				}
				apply();
				if (mq.addEventListener) mq.addEventListener('change', function() { if (pref === 'auto') apply(); });
				window.nimbusSetTheme = function(p) {
					pref = p;
					try { localStorage.setItem('nimbus-theme', p); } catch (e) {}
					apply();
				};
			})();
		