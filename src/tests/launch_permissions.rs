use super::*;

#[test]
fn yolo_respects_user_permission_flag() {
    let (_dir, paths) = temp_paths();
    let env = isolated(&[("OPENROUTER_API_KEY", "sk-or-test")]);
    let plan = launch::plan(
        &request(Harness::Claude, Some("openrouter"), &["--permission-mode=acceptEdits", "fix it"]),
        &paths,
        &env,
    )
    .unwrap();
    assert_eq!(plan.args, os(&["--permission-mode=acceptEdits", "fix it"]));

    let plan = launch::plan(
        &request(
            Harness::Codex,
            Some("openrouter"),
            &["--sandbox=read-only", "--ask-for-approval=on-request", "exec", "cargo test"],
        ),
        &paths,
        &env,
    )
    .unwrap();
    assert!(!plan.args.iter().any(|arg| arg == "--sandbox"));
    assert!(!plan.args.iter().any(|arg| arg == "--ask-for-approval"));
}

#[test]
fn codex_permission_config_overrides_disable_yolo() {
    let (_dir, paths) = temp_paths();
    let env = isolated(&[("OPENROUTER_API_KEY", "synthetic-key")]);
    for config in [
        "sandbox_mode=\"read-only\"",
        "approval_policy=\"on-request\"",
        "default_permissions=\":read-only\"",
        " default_permissions = \":read-only\"",
        " sandbox_mode = \"read-only\"",
        " approval_policy = \"on-request\"",
    ] {
        for flags in [
            vec!["-c".to_string(), config.to_string()],
            vec!["--config".to_string(), config.to_string()],
            vec![format!("--config={config}")],
            vec![format!("-c{config}")],
            vec![format!("-c={config}")],
        ] {
            let mut launch_request = request(Harness::Codex, Some("openrouter"), &["exec"]);
            launch_request.passthrough.extend(flags.iter().map(OsString::from));
            launch_request.passthrough.push("prompt".into());
            let plan = launch::plan(&launch_request, &paths, &env).unwrap();
            assert!(plan.args.starts_with(&launch_request.passthrough), "{flags:?}");
            assert!(!plan.args.iter().any(|arg| arg == "--sandbox"), "{flags:?}");
            assert!(!plan.args.iter().any(|arg| arg == "--ask-for-approval"), "{flags:?}");
        }
    }
}

#[test]
fn rx_no_yolo_disables_injection() {
    let (_dir, paths) = temp_paths();
    let env = isolated(&[("OPENROUTER_API_KEY", "sk-or-test"), ("RX_NO_YOLO", "1")]);
    let plan =
        launch::plan(&request(Harness::Claude, Some("openrouter"), &["fix it"]), &paths, &env)
            .unwrap();
    assert_eq!(plan.args, os(&["fix it"]));
}
