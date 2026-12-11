"""Independent test groups. Each receives a new profile and disposable test data."""
import json
from pathlib import Path
COMMON={'live_native_canvas','installed_mv3_onboarding','host_origin_boundary_initial','real_extension_origin_folder_picker','host_origin_boundary_mounted','automatic_return_to_drawing_boards'}
TRACKS={
 'basic':{'onboarding_shortcuts_search','installed_shortcut_conflict_remap_reload_reset','native_share_and_promo','settings_persist_after_reload','theme_rerender_and_controls'},
 'split':{'disk_autosave','split_fsa_independent_writes','split_keyboard_and_pointer_resize'},
 'conflict':{'disk_autosave','external_conflict_preserves_both'},
 'permission':{'read_only_disk_permission_recovery'},
 'rich':{'selected_disk_board_preserves_png_and_sticky','unmodified_excalidraw_import'},
 'organize':{'explorer_create_rename','favorites_and_templates','multiselect_drag_drop_real_files','duplicate_move_trash_restore','new_nested_whiteboard_and_file_rename'},
 'tabs':{'pin_reorder_restore_real_tabs'},
 'performance':{'thousand_file_search','large_scene_frame_sampling'},
 'workspaces':{'two_user_selected_disk_workspaces','native_folder_permission_denial_preserves_original','automatic_return_to_drawing_other-boards'},
 'lifecycle':{'keeper_close_and_real_permission_recovery'},
}
# The baseline is an immutable, previously published installation archive, not source.
BASELINE_SHA256='94ba3b6ee72f2be35f060b7308adbc0c9a760c7d76ce1e8da8e6e3a31aa5581d'
_fit=json.loads(Path(__file__).with_name('fit-upgrade-contract.json').read_text())
if set(_fit)!={'fit-geometry','fit-updates','fit-upgrade'} or any(not isinstance(v,list) or not v or len(v)!=len(set(v)) or not all(isinstance(k,str) and k for k in v) for v in _fit.values()):
    raise ValueError('Invalid v0.2.0 acceptance case contract')
FIT_TRACKS={k:set(v) for k,v in _fit.items()}

# Supplemental intermediate upgrade: exact C7 internal ZIP, not a release. Mandatory published baseline above remains v0.1.0.
PDF_BASELINE_SHA256='a404b08d7a3d346acf8f1b9f5ab1a15d03bc4424558e0db5537c9d6bab92ae17'
_pdf=json.loads(Path(__file__).with_name('pdf-contract.json').read_text())
if set(_pdf)!={'pdf-capture','pdf-files','pdf-upgrade'} or any(not isinstance(v,list) or not v or len(v)!=len(set(v)) or not all(isinstance(k,str) and k for k in v) for v in _pdf.values()):
    raise ValueError('Invalid PDF acceptance case contract')
PDF_TRACKS={k:set(v) for k,v in _pdf.items()}

# Map cases are written by the independent acceptance owner, not inferred from a run.
_map=json.loads(Path(__file__).with_name('map-contract.json').read_text())
if set(_map)!={'map-interaction','map-upgrade-v01','map-upgrade-v02'} or any(not isinstance(v,list) or not v or len(v)!=len(set(v)) or not all(isinstance(k,str) and k for k in v) for v in _map.values()):
    raise ValueError('Invalid map acceptance case contract')
MAP_TRACKS={k:set(v) for k,v in _map.items()}
MAP_BASELINES={'map-upgrade-v01':('0.1.0',BASELINE_SHA256),'map-upgrade-v02':('0.2.0',PDF_BASELINE_SHA256)}

# Exact, previously published v0.3.0 installation archive, not a source rebuild.
V03_BASELINE_SHA256='787e2033c46f40e8341c3cd8a54aad1948004648a29de86d74fa1f4e6b336901'
_v04=json.loads(Path(__file__).with_name('v04-contract.json').read_text())
if set(_v04)!={'v04-workspace','v04-canvas','v04-presentation','v04-upgrade'} or any(not isinstance(v,list) or not v or len(v)!=len(set(v)) or not all(isinstance(k,str) and k for k in v) for v in _v04.values()):
    raise ValueError('Invalid v0.4.0 acceptance case contract')
V04_TRACKS={k:set(v) for k,v in _v04.items()}
