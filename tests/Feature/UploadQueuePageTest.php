<?php

use App\Models\User;
use App\Support\Media\UploadConfiguration;
use Inertia\Testing\AssertableInertia as Assert;

it('requires authentication for the upload queue', function () {
    $this->get(route('uploads.queue'))->assertRedirect(route('login'));
});

it('renders the queue before the upload detail wildcard without reserving any storage', function () {
    $this->actingAs(User::factory()->create())
        ->get(route('uploads.queue'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('UploadQueue')
            ->where('fingerprintWindowBytes', app(UploadConfiguration::class)->fingerprintWindowBytes));

    $this->assertDatabaseCount('uploads', 0);
});
