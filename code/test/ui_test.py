"""UI checks for the playable page at phone width. Run after build.py: python3 test/ui_test.py"""
import json, pathlib, time
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE = (ROOT / 'rock-manager-music-spike.html').as_uri()
R = {}
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    page = br.new_page(viewport={'width': 390, 'height': 900}, device_scale_factor=2)
    errs = []; page.on('pageerror', lambda e: errs.append(str(e))); page.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    page.goto(PAGE)
    R['info'] = page.inner_text('#info')
    R['timeline_sections'] = page.locator('#timeline div').count()
    R['horizontal_overflow_px'] = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')

    # gig pressure: a bigger gig makes the report worse
    def total_wrong():
        return sum(int(l.split('wrong ')[1].split()[0]) for l in page.inner_text('#report').splitlines() if 'wrong ' in l)
    page.fill('#demand', '10'); page.dispatch_event('#demand', 'input'); small = total_wrong()
    page.fill('#demand', '95'); page.dispatch_event('#demand', 'input'); big = total_wrong()
    R['wrong_notes_small_vs_stadium'] = [small, big]
    R['venue_label_at_95'] = page.inner_text('#demandLbl')
    before = page.inner_text('#report'); page.click('#newGig'); R['new_gig_changes_report'] = page.inner_text('#report') != before

    # round 3: songs are under a minute; the venue drives the review
    R['song_length'] = page.inner_text('#info').split(' · ')[3]
    page.select_option('#style', 'pop'); page.fill('#demand', '20'); page.dispatch_event('#demand', 'input')
    for mid in ['drums1', 'bass1', 'gtr1', 'keys1', 'vox1', 'gtr2', 'vox2']: page.fill('#s_' + mid, '98'); page.dispatch_event('#s_' + mid, 'input')
    page.select_option('#venue', 'popArena'); home = page.inner_text('#review')
    page.select_option('#venue', 'metalFest'); away = page.inner_text('#review')
    page.select_option('#venue', 'metalClub'); club = page.inner_text('#review')
    score = lambda t: float(t.split('Review ')[1].split('/')[0])
    R['pop_review_home_fest_club'] = [score(home), score(away), score(club)]; R['metal_fest_text'] = away
    page.select_option('#style', 'rock'); page.select_option('#venue', 'pub')

    # traits: tapping a chip toggles it and shows in the report
    page.click('.chip[data-m="bass1"][data-t="reliable"]')
    R['trait_in_report'] = 'reliable' in page.inner_text('#report')
    # studio hides the gig controls
    page.click('#ctxSeg button[data-v="studio"]'); R['gig_hidden_in_studio'] = not page.is_visible('#demand')
    page.click('#ctxSeg button[data-v="live"]')

    # layering: manual mode enables the slider and changes the active chips
    page.click('#intSeg button[data-v="manual"]'); page.fill('#int', '10'); page.dispatch_event('#int', 'input')
    R['chips_on_at_manual_10'] = page.locator('#chips .chip.on').count()
    page.click('#intSeg button[data-v="section"]')

    # persistence: save, reload page, record, replay the recording
    page.evaluate('localStorage.clear()')
    page.click('#save'); R['saved_record_bytes'] = int(page.inner_text('#persistInfo').split('Saved: ')[1].split(' ')[0])
    page.click('#record'); R['record_msg'] = page.inner_text('#persistInfo').splitlines()[0]
    R['recording_has_bank'] = 'rm-proc@1#' in page.evaluate("localStorage.getItem('rm.recordings')")
    page.reload(); page.wait_for_selector('#saved button')
    R['items_after_reload'] = page.locator('#saved button').count()
    page.click('#saved button[data-rec]'); R['replay_msg'] = page.inner_text('#persistInfo')

    # live play: playhead moves, a skill change mid-song keeps the position (same song)
    page.click('#play'); page.wait_for_function("document.getElementById('play').textContent.includes('Stop')", timeout=20000); time.sleep(2.0)
    p1 = page.evaluate("parseFloat(document.getElementById('ph').style.left)")
    page.fill('#s_bass1', '10'); page.dispatch_event('#s_bass1', 'input'); time.sleep(2.5)
    R['engine_running'] = page.evaluate("document.getElementById('play').textContent")
    p2 = page.evaluate("parseFloat(document.getElementById('ph').style.left)")
    R['playhead_pct_before_after_skill_change'] = [round(p1, 2), round(p2, 2)]
    page.screenshot(path=str(ROOT / 'test' / 'mobile.png'), full_page=True)
    page.click('#play'); R['stop_label'] = page.inner_text('#play')
    R['page_errors'] = errs
    br.close()
print(json.dumps(R, indent=1))
assert not R['page_errors'] and R['horizontal_overflow_px'] <= 0 and R['timeline_sections'] >= 5
assert R['wrong_notes_small_vs_stadium'][1] > R['wrong_notes_small_vs_stadium'][0] and R['new_gig_changes_report']
assert R['trait_in_report'] and R['gig_hidden_in_studio'] and R['chips_on_at_manual_10'] == 1
assert R['items_after_reload'] == 2 and 'identically' in R['replay_msg'] and R['recording_has_bank']
h, a, c = R['pop_review_home_fest_club']; assert h > a > c and abs(a - 8) <= 0.3, R['pop_review_home_fest_club']
assert int(R['song_length'].split(':')[0]) == 0, R['song_length']
assert R['playhead_pct_before_after_skill_change'][1] > R['playhead_pct_before_after_skill_change'][0] > 0
print('UI CHECKS PASSED')
