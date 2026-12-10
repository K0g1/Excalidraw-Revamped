"""Independent test groups. Each receives a new profile, a new real OS folder, and its own grant."""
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
