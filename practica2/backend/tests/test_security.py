from app.security import hash_password, verify_password


def test_password_hash_is_salted_and_verifies_only_the_original_password():
    first = hash_password("un-password-de-prueba")
    second = hash_password("un-password-de-prueba")

    assert first != second
    assert verify_password("un-password-de-prueba", first)
    assert not verify_password("otra-password", first)
